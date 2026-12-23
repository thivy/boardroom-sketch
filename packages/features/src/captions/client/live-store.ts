import type {
  ActiveRecording,
  Gap,
  OccurrenceCaption,
  RecordingEvent,
  SessionEnd,
} from "@app/contracts";
import { captionKey } from "@app/contracts";
import { createStore } from "../../shared/client/create-store";
import { noticeWrapUp, soundsLikeWrappingUp } from "../../shared/client/meeting-focus";

/** `reconnecting`: the page lost its connection to the app. The recording itself goes on. */
export type Connection = "idle" | "connecting" | "live" | "reconnecting" | "closed";

const live = createStore(
  {
    connection: "idle" as Connection,
    recording: undefined as ActiveRecording | undefined,
    captions: [] as OccurrenceCaption[],
    gaps: [] as Gap[],
    /** `captionKey`s of lines that are on screen but not in the database yet. */
    unsaved: new Set<string>() as ReadonlySet<string>,
    /** The line somebody arriving part way was shown up to. */
    joinedAfter: undefined as string | undefined,
    ended: undefined as { reason: SessionEnd; at: number } | undefined,
  },
  // Nobody is looking any more: stop following. The recording keeps running on the server.
  { onUnused: () => stopFollowing() },
);

export const useLiveStore = live.useStore;

let source: EventSource | undefined;
let following: string | undefined;

const keyOf = (caption: OccurrenceCaption) => captionKey(caption.sessionId, caption.id);

function place(captions: OccurrenceCaption[], caption: OccurrenceCaption) {
  // A line that is still growing is nearly always one of the last few.
  for (let index = captions.length - 1; index >= 0; index--) {
    const known = captions[index];
    if (known.id !== caption.id || known.sessionId !== caption.sessionId) continue;
    const next = [...captions];
    next[index] = { ...caption, startedAt: known.startedAt };
    return next;
  }
  return [...captions, caption];
}

function apply(event: RecordingEvent) {
  switch (event.type) {
    case "caption": {
      if (event.saved && soundsLikeWrappingUp(event.caption.text)) noticeWrapUp(Date.now());
      const key = keyOf(event.caption);
      live.set((state) => {
        const changes: Partial<typeof state> = { captions: place(state.captions, event.caption) };
        if (state.unsaved.has(key) === event.saved) {
          const unsaved = new Set(state.unsaved);
          if (event.saved) unsaved.delete(key);
          else unsaved.add(key);
          changes.unsaved = unsaved;
        }
        return changes;
      });
      break;
    }
    case "state":
      live.set({ recording: event.recording });
      break;
    case "gap":
      live.set((state) => ({
        gaps: [...state.gaps.filter((gap) => gap.id !== event.gap.id), event.gap].sort(
          (a, b) => a.startedAt - b.startedAt,
        ),
      }));
      break;
    case "removed":
      live.set((state) => ({
        captions: state.captions.filter(
          (caption) =>
            caption.id !== event.captionId || caption.sessionId !== state.recording?.session.id,
        ),
      }));
      break;
    case "closed":
      source?.close();
      source = undefined;
      following = undefined;
      live.set({ connection: "closed", ended: { reason: event.reason, at: event.at } });
      break;
  }
}

/**
 * Follows a recording that is running on the server. The stream opens with everything saved so far, so
 * a page that lost its connection fills in what it missed. Not following never stops the recording.
 */
export function followRecording(recording: ActiveRecording) {
  if (following === recording.meetingId) return;
  source?.close();
  following = recording.meetingId;
  live.reset();
  live.set({ connection: "connecting", recording });

  const stream = new EventSource(
    `/api/captions/stream?meeting=${encodeURIComponent(recording.meetingId)}`,
  );
  source = stream;
  let first = true;

  stream.addEventListener("snapshot", (message) => {
    const { recording, captions, gaps } = JSON.parse(message.data) as {
      recording: ActiveRecording;
      captions: OccurrenceCaption[];
      gaps: Gap[];
    };
    const last = captions.at(-1);
    const late = Date.now() - recording.session.startedAt > 20_000;
    live.set({
      connection: "live",
      recording,
      captions,
      gaps,
      ...(first && late && last && { joinedAfter: keyOf(last) }),
    });
    first = false;
  });
  for (const type of ["caption", "state", "gap", "removed", "closed"] as const) {
    stream.addEventListener(type, (message) => apply(JSON.parse(message.data) as RecordingEvent));
  }
  stream.addEventListener("error", () => {
    if (following !== recording.meetingId) return;
    if (stream.readyState === EventSource.CLOSED) {
      // The server answered and there is no such recording any more.
      stream.close();
      following = undefined;
      live.set({ connection: "closed" });
    } else {
      live.set({ connection: "reconnecting" });
    }
  });
}

export function stopFollowing() {
  source?.close();
  source = undefined;
  following = undefined;
  live.reset();
}
