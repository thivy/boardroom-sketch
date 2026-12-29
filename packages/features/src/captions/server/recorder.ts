import type {
  ActiveRecording,
  Caption,
  CaptionEvent,
  CaptionSource,
  Gap,
  GapKind,
  Meeting,
  Occurrence,
  OccurrenceCaption,
  OccurrenceKind,
  RecordingEvent,
  RecordingObserver,
  SessionEnd,
  StoredSession,
  TranscriptStore,
} from "@app/contracts";
import { createCaptionSaver } from "@app/features/captions/server/caption-saver";
import { createCaptionFilter } from "@app/features/captions/server/caption-filter";

type Listener = (event: RecordingEvent) => void;

type Recording = {
  meeting: Meeting;
  kind: OccurrenceKind;
  session: StoredSession;
  state: ActiveRecording["state"];
  captionsVisible?: boolean;
  lastCaptionAt?: number;
  stop: AbortController;
  listeners: Set<Listener>;
  heard: ReturnType<typeof createCaptionFilter>;
  watch?: (signal: AbortSignal, keepFrom: number) => Promise<AsyncIterable<CaptionEvent>>;
  connection: AbortController;
  keepFrom: number;
  resumeFeed?: () => void;
  disconnectedAt?: number;
  saver: ReturnType<typeof createCaptionSaver>;
  /** Lines whose last save failed, so the page can mark them. */
  failing: Set<string>;
  gaps: Map<GapKind, Gap>;
  /** Changes to gaps, one after another, so one is never closed before it is opened. */
  gapWork: Promise<void>;
  paused: boolean;
  /** Paused at some point while disconnected, so nothing on screen after that can be trusted. */
  pausedWhileAway: boolean;
  done: Promise<void>;
};

export type RecorderTiming = {
  /** How long to keep trying after the connection is lost. */
  giveUpMs: number;
  retryMs: number;
  saveRetryMs: number;
  tickMs: number;
  /** A clock that jumped further than this means the computer slept. */
  asleepMs: number;
};

const TIMING: RecorderTiming = {
  giveUpMs: 120_000,
  retryMs: 1_500,
  saveRetryMs: 2_000,
  tickMs: 5_000,
  asleepMs: 30_000,
};

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/**
 * Records meetings on the server, so a recording does not depend on a browser being open: it runs
 * from `start` until `stop` or until the meeting goes away. Browsers follow it with `subscribe`.
 *
 * Only words said while recording are kept. A connection that drops is picked up again, and every
 * stretch with nothing in it is written down as a gap.
 */
export function createRecorder(
  sourceFor: (meetingId: string) => CaptionSource,
  store: TranscriptStore,
  observers: RecordingObserver[] = [],
  timing: Partial<RecorderTiming> = {},
) {
  const { giveUpMs, retryMs, saveRetryMs, tickMs, asleepMs } = { ...TIMING, ...timing };
  const recordings = new Map<string, Recording>();
  const starts = new Map<string, Promise<ActiveRecording>>();

  const view = (recording: Recording): ActiveRecording => ({
    meetingId: recording.meeting.id,
    title: recording.meeting.title,
    kind: recording.kind,
    session: recording.session,
    state: recording.state,
    captionsVisible: recording.captionsVisible,
    unsaved: recording.failing.size,
    lastCaptionAt: recording.lastCaptionAt,
  });

  /** Observers never disturb a recording: one that throws is ignored. */
  const tell = (call: (observer: RecordingObserver) => void) => {
    for (const observer of observers) {
      try {
        call(observer);
      } catch {
        // Ignored on purpose.
      }
    }
  };

  const send = (recording: Recording, event: RecordingEvent) => {
    for (const listener of recording.listeners) listener(event);
  };
  const sendState = (recording: Recording) =>
    send(recording, { type: "state", recording: view(recording) });

  // ---- gaps ----

  function openGap(recording: Recording, kind: GapKind, at: number) {
    recording.gapWork = recording.gapWork
      .then(async () => {
        if (recording.gaps.has(kind)) return;
        const gap = await store.openGap(recording.session.id, kind, at);
        recording.gaps.set(kind, gap);
        send(recording, { type: "gap", gap });
      })
      .catch(() => {});
  }

  function closeGap(recording: Recording, kind: GapKind, at: number) {
    recording.gapWork = recording.gapWork
      .then(async () => {
        const gap = recording.gaps.get(kind);
        if (!gap) return;
        recording.gaps.delete(kind);
        await store.closeGap(gap.id, at);
        send(recording, { type: "gap", gap: { ...gap, endedAt: at } });
      })
      .catch(() => {});
  }

  // ---- captions ----

  function receive(
    recording: Recording,
    event: Exclude<CaptionEvent, { type: "ended" }>,
    attached: "first" | "again",
  ) {
    if (event.type === "status") {
      recording.captionsVisible = event.captionsVisible;
      if (event.captionsVisible) closeGap(recording, "captions_off", Date.now());
      else openGap(recording, "captions_off", Date.now());
      sendState(recording);
      return;
    }

    const { caption } = event;
    const mayRepeat = event.mayRepeat === true || event.alreadyShown === true;
    const saidBefore = event.alreadyShown && (attached === "first" || recording.pausedWhileAway);
    const timed = recording.watch && recording.kind === "meeting";
    if (
      timed &&
      (recording.paused || recording.stop.signal.aborted || caption.at < recording.keepFrom)
    )
      return;
    const accepted = timed
      ? caption
      : recording.heard.update(caption, mayRepeat, !!saidBefore || recording.paused);
    if (!accepted) return;
    recording.lastCaptionAt = Date.now();
    recording.disconnectedAt = undefined;
    recording.saver.add(accepted);
  }

  async function follow(
    recording: Recording,
    events: AsyncIterable<CaptionEvent>,
    attached: "first" | "again",
  ) {
    try {
      for await (const event of events) {
        if (event.type === "ended") return "ended";
        receive(recording, event, attached);
      }
    } catch {
      // The source failed; whether the meeting is over is worked out next.
    }
  }

  /** After the events stopped: the meeting ended, it was stopped, or the connection dropped and can be picked up. */
  async function pickUp(
    recording: Recording,
    lostAt: number,
  ): Promise<AsyncIterable<CaptionEvent> | SessionEnd> {
    const { signal } = recording.stop;
    const source = sourceFor(recording.meeting.id);
    let missing = 0;
    let attempts = 0;
    while (
      !signal.aborted &&
      ((recording.paused && recording.watch) || Date.now() - lostAt < giveUpMs)
    ) {
      try {
        if (recording.watch) {
          if (recording.paused) {
            await new Promise<void>((resolve) => {
              recording.resumeFeed = resolve;
            });
            recording.resumeFeed = undefined;
            if (signal.aborted) return "stopped";
            lostAt = Date.now();
          }
          recording.connection = new AbortController();
          return await recording.watch(
            AbortSignal.any([signal, recording.connection.signal]),
            recording.keepFrom,
          );
        }
        if ("resolve" in source) return "lost";
        const meetings = await source.listMeetings();
        if (meetings.some((item) => item.id === recording.meeting.id)) {
          return await source.watch(recording.meeting.id, signal);
        }
        // Teams answers and the meeting is not there. Asked twice, because its window can be reloading.
        if (++missing >= 2) return "ended";
      } catch {
        missing = 0;
      }
      if (recording.state !== "reconnecting") {
        recording.state = "reconnecting";
        sendState(recording);
      }
      await wait(Math.min(15000, retryMs * 2 ** attempts++), signal);
    }
    return signal.aborted ? "stopped" : "lost";
  }

  async function run(recording: Recording, first: AsyncIterable<CaptionEvent>) {
    let events = first;
    let attached: "first" | "again" = "first";
    let reason: SessionEnd = "stopped";
    let endedAt: number;

    let lastTick = Date.now();
    const ticker = setInterval(() => {
      const now = Date.now();
      if (now - lastTick > asleepMs) {
        openGap(recording, "asleep", lastTick);
        closeGap(recording, "asleep", now);
      }
      lastTick = now;
    }, tickMs);
    ticker.unref?.();

    while (true) {
      const outcome = await follow(recording, events, attached);
      endedAt = Date.now();
      if (recording.stop.signal.aborted) break;
      if (outcome === "ended") {
        reason = "ended";
        break;
      }

      const lostAt = endedAt;
      recording.pausedWhileAway = recording.paused;
      const interrupted = !recording.connection.signal.aborted;
      if (recording.watch && interrupted) {
        recording.disconnectedAt ??= lostAt;
        recording.state = "reconnecting";
        sendState(recording);
        await wait(retryMs, recording.stop.signal);
      }
      const next = await pickUp(recording, recording.disconnectedAt ?? lostAt);
      if (typeof next === "string") {
        reason = next;
        if (next === "lost") endedAt = lostAt;
        break;
      }
      if (interrupted) {
        openGap(recording, "lost", lostAt);
        closeGap(recording, "lost", Date.now());
      }
      recording.state = recording.paused ? "paused" : "recording";
      if (recording.pausedWhileAway) recording.heard.pause();
      attached = "again";
      sendState(recording);
      events = next;
    }

    clearInterval(ticker);
    await recording.saver.finish();
    await recording.gapWork;
    await store.endSession(recording.session.id, endedAt, reason).catch(() => {});
    recording.session = { ...recording.session, endedAt, endReason: reason };
    recordings.delete(recording.meeting.id);
    tell((observer) => observer.ended(view(recording)));
    send(recording, { type: "closed", reason, at: endedAt });
  }

  async function open(
    meetingId: string,
    kind: OccurrenceKind,
    emptyId?: number,
  ): Promise<ActiveRecording> {
    const source = sourceFor(meetingId);
    const resolved = "resolve" in source ? source.resolve(meetingId) : undefined;
    const meeting =
      "listMeetings" in source
        ? (await source.listMeetings()).find((item) => item.id === meetingId)
        : resolved?.meeting;
    if (!meeting) throw new Error("That meeting has ended.");

    const stop = new AbortController();
    const connection = new AbortController();
    const keepFrom = Date.now();
    const events =
      "watch" in source
        ? await source.watch(meetingId, stop.signal)
        : await resolved!.watch(AbortSignal.any([stop.signal, connection.signal]), keepFrom);
    const session = await store
      .startSession(meeting, keepFrom, kind, emptyId)
      .catch(async (error) => {
        stop.abort();
        if (resolved) {
          const iterator = events[Symbol.asyncIterator]();
          await iterator.next();
          await iterator.return?.();
        }
        throw error;
      });
    const placed = (caption: Caption): OccurrenceCaption => ({
      ...caption,
      sessionId: session.id,
      startedAt: firstSeen.get(caption.id) ?? caption.at,
    });
    const firstSeen = new Map<string, number>();

    const recording: Recording = {
      meeting,
      kind,
      session,
      state: "recording",
      stop,
      listeners: new Set(),
      heard: createCaptionFilter(),
      watch: resolved?.watch,
      connection,
      keepFrom,
      failing: new Set(),
      gaps: new Map(),
      gapWork: Promise.resolve(),
      paused: false,
      pausedWhileAway: false,
      done: Promise.resolve(),
      saver: createCaptionSaver({
        retryMs: saveRetryMs,
        save: (caption) => {
          if (!firstSeen.has(caption.id)) firstSeen.set(caption.id, caption.at);
          return store.saveCaption(session.id, {
            ...caption,
            startedAt: firstSeen.get(caption.id),
          });
        },
        onSaved(caption) {
          const wasFailing = recording.failing.delete(caption.id);
          send(recording, { type: "caption", caption: placed(caption), saved: true });
          if (wasFailing) sendState(recording);
          tell((observer) => observer.caption(view(recording), caption));
        },
        onFailed(caption) {
          recording.failing.add(caption.id);
          send(recording, { type: "caption", caption: placed(caption), saved: false });
          sendState(recording);
        },
      }),
    };
    recordings.set(meetingId, recording);
    tell((observer) => observer.started?.(view(recording)));
    recording.done = run(recording, events);
    return view(recording);
  }

  return {
    active(): ActiveRecording[] {
      return [...recordings.values()].map(view);
    },

    /** Marks occurrences that are being recorded right now. */
    isRecording: (occurrence: Pick<Occurrence, "id">) =>
      [...recordings.values()].some((item) => item.session.occurrenceId === occurrence.id),

    /**
     * Starts recording a meeting, or returns the recording already running for it. Calls made while
     * the recording is still starting share it, so a double click cannot record a meeting twice.
     */
    async start(
      meetingId: string,
      kind: OccurrenceKind = "meeting",
      emptyId?: number,
    ): Promise<ActiveRecording> {
      if (emptyId !== undefined && (!Number.isSafeInteger(emptyId) || emptyId < 1))
        throw new Error("Invalid workspace item.");
      const running = recordings.get(meetingId);
      if (emptyId !== undefined && (running || starts.has(meetingId)))
        throw new Error("That meeting is already being recorded.");
      if (running) return view(running);

      let starting = starts.get(meetingId);
      if (!starting) {
        starting = open(meetingId, kind, emptyId).finally(() => starts.delete(meetingId));
        starts.set(meetingId, starting);
      }
      return starting;
    },

    busy: () => starts.size > 0 || [...recordings.values()].some((item) => item.kind === "meeting"),

    /** Ends a recording once everything it holds is saved. False when there is none. */
    async stop(meetingId: string): Promise<boolean> {
      const recording = recordings.get(meetingId);
      if (!recording) return false;
      recording.stop.abort();
      recording.resumeFeed?.();
      await recording.done;
      return true;
    },

    async stopAll(): Promise<void> {
      await Promise.all([...recordings.keys()].map((meetingId) => this.stop(meetingId)));
    },

    /** Stops keeping what is said, without leaving the meeting. Nothing said until `resume` is ever saved. */
    pause(meetingId: string): ActiveRecording | undefined {
      const recording = recordings.get(meetingId);
      if (!recording || recording.paused) return recording && view(recording);
      recording.paused = true;
      if (recording.watch && recording.kind === "meeting") recording.connection.abort();
      recording.heard.pause();
      if (recording.state === "reconnecting") recording.pausedWhileAway = true;
      if (recording.state === "recording") recording.state = "paused";
      openGap(recording, "paused", Date.now());
      sendState(recording);
      return view(recording);
    },

    resume(meetingId: string): ActiveRecording | undefined {
      const recording = recordings.get(meetingId);
      if (!recording || !recording.paused) return recording && view(recording);
      recording.paused = false;
      recording.disconnectedAt = undefined;
      recording.keepFrom = Date.now();
      recording.resumeFeed?.();
      if (recording.state === "paused") recording.state = "recording";
      closeGap(recording, "paused", Date.now());
      sendState(recording);
      return view(recording);
    },

    /**
     * Follows a recording: `onSnapshot` gets the lines saved so far in this occurrence, then `listener`
     * gets every event until the recording ends. Returns undefined when the meeting is not being recorded.
     */
    async subscribe(
      meetingId: string,
      onSnapshot: (recording: ActiveRecording, captions: OccurrenceCaption[], gaps: Gap[]) => void,
      listener: Listener,
    ): Promise<(() => void) | undefined> {
      const recording = recordings.get(meetingId);
      if (!recording) return undefined;

      // Events that arrive while the snapshot is read are held back, so no line is lost or shown twice.
      const pending: RecordingEvent[] = [];
      let ready = false;
      const hold: Listener = (event) => (ready ? listener(event) : pending.push(event));
      recording.listeners.add(hold);

      await recording.saver.idle();
      const saved = await store.getOccurrence(recording.session.occurrenceId);
      onSnapshot(view(recording), saved?.captions ?? [], saved?.gaps ?? []);
      ready = true;
      for (const event of pending) listener(event);

      return () => recording.listeners.delete(hold);
    },
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
