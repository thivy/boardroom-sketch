import type {
  ActiveRecording,
  Caption,
  GraphStore,
  IdeaObserver,
  LiveGraphStatus,
  PipelineEventKind,
  PipelineLog,
  RecordingObserver,
  StructuredModel,
  TranscriptStore,
} from "@app/contracts";
import { lineKeys, turnsOfOccurrence } from "./build";
import { createAliases, openThreads } from "./context";
import { EXTRACT_MAX_TURNS, EXTRACT_TIMEOUT_MS, extractTurns } from "./extraction";
import { REVIEW_TIMEOUT_MS, reviewGraph } from "./review";
import {
  TRIAGE_INSTRUCTIONS,
  TRIAGE_SCHEMA,
  holdToRules,
  parseVerdict,
  triagePrompt,
  type Verdict,
} from "./triage";
import { createTurnBuilder, type Turn } from "./turns";

export type GraphPipelineOptions = {
  graph: GraphStore;
  log: PipelineLog;
  transcripts: TranscriptStore;
  /** Opens the model as the account in use now. A recording keeps the one it started with. */
  openModel: () => Promise<StructuredModel>;
  /**
   * Asked on every caption. While it is false nothing new is followed, and a recording that was being
   * followed is finished off.
   */
  enabled: () => boolean;
  /** Told when the graph gains something, and when a meeting's graph is complete. */
  ideas?: IdeaObserver[];
};

type Entry = { turn: Turn; queuedAt: number; verdict?: Verdict; attempts: number };

const MAX_ATTEMPTS = 2;
/** How long turns wait for company before being extracted. */
const FLUSH_MS = 12_000;
/** Triage calls in flight at once. */
const TRIAGE_CONCURRENCY = 2;
/** Turns waiting for Triage beyond this go on without a verdict. */
const TRIAGE_BACKLOG = 6;
const TRIAGE_TIMEOUT_MS = 30_000;
/** A ceiling on model calls per recording, so a long meeting cannot run up usage unnoticed. */
const MAX_MODEL_CALLS = 400;
/** Extractions between two looks across the graph, and how many turns each look reads. */
const CONNECT_EVERY = 4;
const CONNECT_TURNS = 30;
/** Words this old that are still not understood mean the graph is falling behind. */
const BEHIND_MS = 75_000;

/**
 * Builds a meeting's graph while it is recorded. Finished turns go to Triage, which runs beside
 * everything else and only advises, and in batches to Extract, which proposes changes that plain
 * code checks and saves. Every few batches Connect looks across what was built, and when the recording
 * ends Wrap up reads all of it. One recording has one writer, so changes land in order.
 */
export function createGraphPipeline({
  graph,
  log,
  transcripts,
  openModel,
  enabled,
  ideas = [],
}: GraphPipelineOptions) {
  const runs = new Map<number, ReturnType<typeof createRun>>();
  /** Runs whose recording is over but whose graph is not, by occurrence. */
  const finishing = new Map<number, ReturnType<typeof createRun>>();

  const announce = (call: (observer: IdeaObserver) => void) => {
    for (const observer of ideas) {
      try {
        call(observer);
      } catch {
        // What is built from the graph never disturbs it.
      }
    }
  };

  function finish(sessionId: number) {
    const run = runs.get(sessionId);
    if (!run) return;
    runs.delete(sessionId);
    finishing.set(run.occurrenceId, run);
    void run.end().finally(() => {
      if (finishing.get(run.occurrenceId) === run) finishing.delete(run.occurrenceId);
    });
  }

  function createRun(recording: ActiveRecording) {
    const { occurrenceId } = recording.session;
    const stop = new AbortController();
    const recent: Turn[] = [];
    const pending: Entry[] = [];
    const triageQueue: { entry: Entry; before: Turn[] }[] = [];
    const read = new Set<string>();
    const forgotten = new Set<string>();
    let model: Promise<StructuredModel> | undefined;
    let triageActive = 0;
    let extracting: Promise<void> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timerDue = Infinity;
    let calls = 0;
    let overBudget = false;
    let failures = 0;
    let lastError: string | null = null;
    let sinceConnect = 0;
    let wantsConnect = false;
    let since: number | null = null;
    let ended = false;
    let drained: Promise<void> | undefined;

    const emit = (kind: PipelineEventKind, detail: Record<string, unknown>) =>
      log.record(occurrenceId, kind, detail).catch(() => {});

    /** One account for the whole recording; asked for again only when it could not be opened. */
    const modelOf = () => {
      model ??= openModel().catch((error) => {
        model = undefined;
        throw error;
      });
      return model;
    };

    function failed(error: unknown) {
      failures++;
      lastError = error instanceof Error ? error.message : String(error);
      return lastError;
    }
    function worked() {
      failures = 0;
      lastError = null;
    }

    /** Counts a model call against the ceiling; false once it is spent. */
    function spend(step: string): boolean {
      if (calls < MAX_MODEL_CALLS) {
        calls++;
        return true;
      }
      if (!overBudget) {
        overBudget = true;
        void emit("error", {
          step,
          message: `Reached the limit of ${MAX_MODEL_CALLS} model calls for this recording`,
        });
      }
      return false;
    }

    // ---- Triage: advice only, never in the way ----

    async function triage(entry: Entry, before: Turn[]) {
      if (!spend("triage")) return;
      const started = Date.now();
      try {
        const { id } = await graph.ensureGraph(occurrenceId);
        const current = await graph.getGraph(id);
        const aliases = createAliases();
        const prompt = triagePrompt(entry.turn, before, openThreads(current), aliases);
        const answer = await (
          await modelOf()
        ).complete(
          { instructions: TRIAGE_INSTRUCTIONS, prompt, schema: TRIAGE_SCHEMA, effort: "low" },
          AbortSignal.any([stop.signal, AbortSignal.timeout(TRIAGE_TIMEOUT_MS)]),
        );
        const verdict = parseVerdict(answer.value, aliases);
        if (!verdict) throw new Error("The verdict was not one of the allowed shapes");
        const held = holdToRules(verdict, before.at(-1));
        entry.verdict = held.verdict;
        if (held.verdict.wakeConnect) wantsConnect = true;
        await emit("triage", {
          turnId: entry.turn.id,
          speaker: entry.turn.speaker,
          ...held.verdict,
          modelRoute: verdict.route,
          overridden: held.overridden,
          model: answer.model,
          ms: Date.now() - started,
        });
        if (held.verdict.route === "extract_now") schedule(0);
      } catch (error) {
        // Fail open: with no verdict the turn goes to Extract like any other.
        await emit("error", {
          step: "triage",
          turnId: entry.turn.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    function pumpTriage() {
      while (triageActive < TRIAGE_CONCURRENCY && triageQueue.length > 0) {
        const next = triageQueue.shift()!;
        triageActive++;
        void triage(next.entry, next.before).finally(() => {
          triageActive--;
          pumpTriage();
        });
      }
    }

    // ---- Extract, and Connect after every few: one at a time ----

    function schedule(ms: number) {
      const due = Date.now() + ms;
      if (timer && due >= timerDue) return;
      clearTimeout(timer);
      timerDue = due;
      timer = setTimeout(() => void flush(false), ms);
      timer.unref?.();
    }

    function flush(force: boolean): Promise<void> {
      clearTimeout(timer);
      timer = undefined;
      timerDue = Infinity;
      if (extracting) return extracting;
      if (pending.length === 0) return Promise.resolve();

      const oldest = Math.min(...pending.map((entry) => entry.queuedAt));
      const wait = FLUSH_MS - (Date.now() - oldest);
      const urgent = pending.some((entry) => entry.verdict?.route === "extract_now");
      if (!force && !ended && !urgent && wait > 0) {
        schedule(wait);
        return Promise.resolve();
      }
      extracting = extract()
        .then(connect)
        .finally(() => {
          extracting = undefined;
          if (pending.length > 0 && !stop.signal.aborted) schedule(ended ? 0 : 1_000);
        });
      return extracting;
    }

    async function deps() {
      const { id: graphId } = await graph.ensureGraph(occurrenceId);
      return { graph, log, model: await modelOf(), occurrenceId, graphId };
    }

    async function extract() {
      // Triage's skips are honoured; the words stay in the transcript for Wrap up to read again.
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].verdict?.route !== "skip") continue;
        for (const key of lineKeys([pending[i].turn])) read.add(key);
        pending.splice(i, 1);
      }
      const batch = pending.slice(0, EXTRACT_MAX_TURNS).filter((entry) => entry.turn.lines.length);
      if (batch.length === 0) {
        pending.length = 0;
        return;
      }
      if (!spend("extract")) {
        pending.length = 0;
        return;
      }

      try {
        const context = await deps();
        const result = await extractTurns(
          context,
          batch.map((entry) => entry.turn),
          [...new Set(batch.flatMap((entry) => entry.verdict?.touches ?? []))],
          AbortSignal.any([stop.signal, AbortSignal.timeout(EXTRACT_TIMEOUT_MS)]),
        );
        pending.splice(0, batch.length);
        for (const key of lineKeys(batch.map((entry) => entry.turn))) read.add(key);
        worked();
        sinceConnect++;
        if (result.accepted > 0) {
          const { graphId } = context;
          announce((observer) => observer.changed({ occurrenceId, graphId, live: !ended }));
        }
      } catch (error) {
        const message = failed(error);
        for (const entry of batch) entry.attempts++;
        const exhausted = batch.filter((entry) => entry.attempts >= MAX_ATTEMPTS);
        for (const entry of exhausted) pending.splice(pending.indexOf(entry), 1);
        await emit("error", {
          step: "extract",
          turnIds: batch.map((entry) => entry.turn.id),
          message,
          gaveUp: exhausted.length,
        });
      }
    }

    async function connect() {
      const due = sinceConnect >= CONNECT_EVERY || (wantsConnect && sinceConnect > 0);
      // Wrap up does the same over the whole meeting, so there is no point at the very end.
      if (!due || ended || pending.length > EXTRACT_MAX_TURNS || !spend("connect")) return;
      sinceConnect = 0;
      wantsConnect = false;
      try {
        const context = await deps();
        const result = await reviewGraph(
          context,
          "connect",
          recent.slice(-CONNECT_TURNS),
          AbortSignal.any([stop.signal, AbortSignal.timeout(REVIEW_TIMEOUT_MS)]),
        );
        worked();
        if (result.accepted > 0) {
          const { graphId } = context;
          announce((observer) => observer.changed({ occurrenceId, graphId, live: true }));
        }
      } catch (error) {
        await emit("error", { step: "connect", message: failed(error) });
      }
    }

    /** Reads the whole occurrence once more, now that it is over. */
    async function wrapUp() {
      const transcript = await transcripts.getOccurrence(occurrenceId);
      const turns = transcript ? turnsOfOccurrence(transcript.captions) : [];
      if (turns.length === 0) return;
      for (let tries = 1; tries <= MAX_ATTEMPTS; tries++) {
        try {
          const context = await deps();
          await reviewGraph(context, "wrap_up", turns, AbortSignal.timeout(REVIEW_TIMEOUT_MS));
          worked();
          const { graphId } = context;
          announce((observer) => observer.settled({ occurrenceId, graphId }));
          return;
        } catch (error) {
          await emit("error", { step: "wrap_up", message: failed(error), attempt: tries });
        }
      }
    }

    // ---- Turns ----

    const builder = createTurnBuilder(recording.session.id, (turn) => {
      const lines = turn.lines.filter((line) => !forgotten.has(line.id));
      if (lines.length === 0) return;
      const kept = { ...turn, lines };
      since ??= kept.startedAt;
      const entry: Entry = { turn: kept, queuedAt: Date.now(), attempts: 0 };
      const before = recent.slice(-2);
      recent.push(kept);
      if (recent.length > CONNECT_TURNS) recent.shift();
      pending.push(entry);
      triageQueue.push({ entry, before });
      while (triageQueue.length > TRIAGE_BACKLOG) {
        const dropped = triageQueue.shift()!;
        void emit("error", {
          step: "triage",
          turnId: dropped.entry.turn.id,
          message: "Skipped: Triage was behind",
        });
      }
      pumpTriage();
      schedule(FLUSH_MS);
    });

    return {
      occurrenceId,

      add(caption: Caption) {
        if (ended) return;
        since ??= Date.now();
        builder.add(caption);
      },

      forget(captionId: string) {
        forgotten.add(captionId);
        builder.forget(captionId);
        for (const turn of [...recent, ...pending.map((entry) => entry.turn)]) {
          turn.lines = turn.lines.filter((line) => line.id !== captionId);
        }
      },

      status(): LiveGraphStatus {
        const oldest = pending[0]?.turn.startedAt ?? null;
        const late = oldest !== null && Date.now() - oldest > BEHIND_MS;
        return {
          state: ended
            ? "finishing"
            : overBudget
              ? "limit"
              : failures >= 2
                ? "failing"
                : late
                  ? "behind"
                  : "following",
          since,
          waiting: pending.length,
          waitingSince: oldest,
          read: [...read],
          error: lastError,
        };
      },

      /** Ends the recording: the turn in progress is finished, everything pending is read, then all of it is reviewed. */
      end(): Promise<void> {
        if (drained) return drained;
        ended = true;
        builder.flush();
        drained = (async () => {
          for (let round = 0; pending.length > 0 && round < 20; round++) await flush(true);
          await extracting;
          stop.abort();
          await wrapUp();
        })();
        return drained;
      },
    };
  }

  const observer: RecordingObserver = {
    caption(recording, caption) {
      const id = recording.session.id;
      if (!enabled()) {
        // Switched off part-way: what was already read still gets extracted.
        finish(id);
        return;
      }
      let run = runs.get(id);
      if (!run) {
        // Switched on part-way: the graph follows the meeting from here.
        run = createRun(recording);
        runs.set(id, run);
      }
      run.add(caption);
    },
    ended(recording) {
      finish(recording.session.id);
    },
    removed(sessionId, captionId) {
      runs.get(sessionId)?.forget(captionId);
    },
  };

  return {
    observer,

    /** How the live graph is doing for an occurrence; undefined when nothing is following it. */
    status(occurrenceId: number): LiveGraphStatus | undefined {
      const run =
        [...runs.values()].find((item) => item.occurrenceId === occurrenceId) ??
        finishing.get(occurrenceId);
      return run?.status();
    },
  };
}

export type GraphPipeline = ReturnType<typeof createGraphPipeline>;
