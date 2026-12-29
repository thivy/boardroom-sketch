import type { OpenAgents } from "@app/agents";
import { AccountError, ModelUnavailableError } from "@app/contracts";
import type {
  ActiveRecording,
  Caption,
  GraphStore,
  IdeaObserver,
  LiveGraphStatus,
  PipelineEventKind,
  PipelineLog,
  RecordingObserver,
  TranscriptStore,
} from "@app/contracts";
import { lineKeys, turnsOfOccurrence } from "@app/features/graph/server/build";
import type { BoardEngine } from "@app/features/graph/server/board";

import { EXTRACT_MAX_TURNS, extractTurns } from "@app/features/graph/server/extraction";
import { reviewGraph } from "@app/features/graph/server/review";
import { holdToRules, parseVerdict, type Verdict } from "@app/features/graph/server/triage";
import { createTurnBuilder, type Turn } from "@app/features/graph/server/turns";

export type GraphPipelineOptions = {
  board?: BoardEngine;
  graph: GraphStore;
  log: PipelineLog;
  transcripts: TranscriptStore;
  /** Binds agents to the account in use now. A recording keeps the one it started with. */
  openAgents: OpenAgents<"triage" | "extract" | "connect" | "wrapUp" | "nudge">;
  /**
   * Asked on every caption. While it is false nothing new is followed, and a recording that was being
   * followed is finished off.
   */
  enabled: () => boolean;
  /** Told when the graph gains something, and when a meeting's graph is complete. */
  ideas?: IdeaObserver[];
};

type Entry = { turn: Turn; before: Turn[]; queuedAt: number; verdict?: Verdict; attempts: number };

const MAX_ATTEMPTS = 2;
/** How long turns wait for company before being extracted. */
const FLUSH_MS = 12_000;
/** Triage calls in flight at once. */
const TRIAGE_CONCURRENCY = 2;
/** Turns waiting for Triage beyond this go on without a verdict. */
const TRIAGE_BACKLOG = 6;

/** A ceiling on model calls per recording, so a long meeting cannot run up usage unnoticed. */
const MAX_MODEL_CALLS = 400;
/** Extractions between two looks across the conversation and graph. */
const CONNECT_EVERY = 4;
/** Words this old that are still not understood mean the graph is falling behind. */
const BEHIND_MS = 75_000;

/**
 * Builds a meeting's graph while it is recorded. Finished turns go to Triage, which runs beside
 * everything else and only advises, and in batches to Extract, which proposes changes that plain
 * code checks and saves. Every few batches Connect looks across what was built, and when the recording
 * ends Wrap up reads all of it. One recording has one writer, so changes land in order.
 */
export function createGraphPipeline({
  board,
  graph,
  log,
  transcripts,
  openAgents,
  enabled,
  ideas = [],
}: GraphPipelineOptions) {
  const runs = new Map<number, ReturnType<typeof createRun>>();
  const starting = new Map<number, ReturnType<typeof openAgents>>();
  const identities = new Map<number, Promise<string>>();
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
    starting.delete(sessionId);
    identities.delete(sessionId);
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
    const sessionId = recording.session.id;
    const account = identities.get(sessionId) ?? board?.account();
    const scope = account?.then(async (key) => ({
      account: key,
      occurrenceId,
      sessionId,
      graphId: (await graph.ensureGraph(occurrenceId)).id,
    }));
    void scope?.catch((error) => console.error("Could not bind board", error));
    const outstanding = new Set<Promise<void>>();
    let linking: Promise<void> | undefined;
    const stop = new AbortController();
    const history: Turn[] = [];
    const pending: Entry[] = [];
    const triageQueue: { entry: Entry; before: Turn[] }[] = [];
    const read = new Set<string>();
    let bound = starting.get(recording.session.id);
    starting.delete(recording.session.id);
    let triageActive = 0;
    let extracting: Promise<void> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timerDue = Infinity;
    let calls = 0;
    let overBudget = false;
    let failures = 0;
    let lastError: string | null = null;
    let unavailable: string | null = null;
    let sinceConnect = 0;
    let wantsConnect = false;
    let since: number | null = null;
    let ended = false;
    let drained: Promise<void> | undefined;

    const emit = (kind: PipelineEventKind, detail: Record<string, unknown>) =>
      log.record(occurrenceId, kind, detail).catch(() => {});

    /** Do not move a recording to another account after an access failure. */
    const agentsOf = () => {
      bound ??= openAgents(occurrenceId, true);
      return bound;
    };

    function failed(error: unknown) {
      failures++;
      if (error instanceof ModelUnavailableError || error instanceof AccountError)
        unavailable = error.message;
      lastError = error instanceof Error ? error.message : String(error);
      return lastError;
    }
    function worked() {
      failures = 0;
      lastError = null;
    }

    /** Counts a model call against the ceiling; false once it is spent. */
    function spend(step: string): boolean {
      if (!enabled()) return false;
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
        const quotes = await graph.quotes(id);
        const agents = await agentsOf();
        const answer = await agents.triage(
          { turn: entry.turn, earlier: before, graph: current, quotes },
          stop.signal,
        );
        const verdict = parseVerdict(answer.value, answer.context.aliases);
        const held = holdToRules(verdict, before.at(-1));
        entry.verdict = held.verdict;
        if (held.verdict.wakeConnect) wantsConnect = true;
        await emit("triage", {
          graphId: id,
          modelUse: answer.modelUse,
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
        if (error instanceof ModelUnavailableError || error instanceof AccountError) failed(error);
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
      const full = pending.length >= EXTRACT_MAX_TURNS;
      if (!force && !ended && !urgent && !full && wait > 0) {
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
      return { graph, log, agents: await agentsOf(), occurrenceId, graphId };
    }

    async function extract() {
      // Triage's skips are honoured; the words stay in the transcript for Wrap up to read again.
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].verdict?.route !== "skip") continue;
        for (const key of lineKeys([pending[i].turn])) read.add(key);
        pending.splice(i, 1);
      }
      const batch = pending.slice(0, EXTRACT_MAX_TURNS);
      if (batch.length === 0) return;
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
          stop.signal,
          batch[0].before,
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
        for (const entry of batch)
          entry.attempts +=
            error instanceof ModelUnavailableError || error instanceof AccountError
              ? MAX_ATTEMPTS
              : 1;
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
        const result = await reviewGraph(context, "connect", history, stop.signal);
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
          await reviewGraph(context, "wrap_up", turns);
          worked();
          const { graphId } = context;
          announce((observer) => observer.settled({ occurrenceId, graphId }));
          return;
        } catch (error) {
          await emit("error", { step: "wrap_up", message: failed(error), attempt: tries });
          if (error instanceof ModelUnavailableError || error instanceof AccountError) return;
        }
      }
    }

    // ---- Turns ----

    async function dispatch(engine: BoardEngine, entry: Entry) {
      try {
        const context = await scope;
        if (!context || !enabled()) return;
        const jobs = await engine.live(context, entry.turn, entry.before);
        const problem = jobs.find((j) => j.state === "failed" && j.role !== "triage");
        if (problem) {
          if (problem.error?.startsWith("Reached the limit")) overBudget = true;
          failed(new Error(problem.error));
        } else {
          for (const key of lineKeys([entry.turn])) read.add(key);
        }
        if (jobs.some((j) => j.role !== "triage")) sinceConnect++;
        if (
          !ended &&
          !linking &&
          enabled() &&
          (engine.wakeConnect(sessionId) || sinceConnect >= CONNECT_EVERY)
        ) {
          sinceConnect = 0;
          linking = engine
            .step(context, "connect", [...history])
            .then(() => {})
            .finally(() => {
              linking = undefined;
            });
          await linking;
        }
      } catch (error) {
        await emit("error", { step: "board", message: failed(error) });
      } finally {
        pending.splice(pending.indexOf(entry), 1);
      }
    }

    const builder = createTurnBuilder(recording.session.id, (turn) => {
      since ??= turn.startedAt;
      const before = history.slice(-2);
      const entry: Entry = { turn, before, queuedAt: Date.now(), attempts: 0 };
      history.push(turn);
      pending.push(entry);
      if (board) {
        const task = dispatch(board, entry);
        outstanding.add(task);
        void task.finally(() => outstanding.delete(task));
        return;
      }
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
      schedule(pending.length >= EXTRACT_MAX_TURNS ? 0 : FLUSH_MS);
    });

    return {
      occurrenceId,
      agentsOf,

      add(caption: Caption) {
        if (ended) return;
        since ??= Date.now();
        builder.add(caption);
      },

      status(): LiveGraphStatus {
        const oldest = pending[0]?.turn.startedAt ?? null;
        const late = oldest !== null && Date.now() - oldest > BEHIND_MS;
        return {
          state: ended
            ? "finishing"
            : overBudget
              ? "limit"
              : unavailable || failures >= 2
                ? "failing"
                : late
                  ? "behind"
                  : "following",
          since,
          collecting: enabled() && builder.openSince() !== undefined,
          waiting: pending.length,
          waitingSince: oldest,
          read: [...read],
          error: unavailable ?? lastError,
        };
      },

      /** Ends the recording: the turn in progress is finished, everything pending is read, then all of it is reviewed. */
      end(): Promise<void> {
        if (drained) return drained;
        ended = true;
        builder.flush();
        if (board) {
          drained = (async () => {
            await Promise.all(outstanding);
            board.wakeConnect(sessionId);
            const context = await scope;
            if (!context || !enabled()) return;
            await board.wait(context);
            const transcript = await transcripts.getOccurrence(occurrenceId);
            const turns = transcript ? turnsOfOccurrence(transcript.captions) : [];
            if (!turns.length) return;
            await board.step(context, "wrap_up", turns);
            announce((observer) => observer.settled({ occurrenceId, graphId: context.graphId }));
          })().catch(async (error) => {
            await emit("error", { step: "wrap_up", message: failed(error) });
          });
          return drained;
        }
        if (!enabled()) {
          clearTimeout(timer);
          pending.length = 0;
          triageQueue.length = 0;
          stop.abort();
          return Promise.resolve();
        }
        drained = (async () => {
          for (let round = 0; pending.length > 0 && round < 20; round++) await flush(true);
          await extracting;
          stop.abort();
          if (enabled()) await wrapUp();
        })();
        return drained;
      },
    };
  }

  const observer: RecordingObserver = {
    started(recording) {
      if (!enabled()) return;
      if (board) {
        const identity = board.account();
        identities.set(recording.session.id, identity);
        void identity.catch((error) => console.error("Could not bind recording account", error));
      }
      const agents = openAgents(recording.session.occurrenceId, true);
      starting.set(recording.session.id, agents);
      void agents.catch((error) => console.error("Could not bind live meeting agents", error));
    },
    caption(recording, caption) {
      const id = recording.session.id;
      if (!enabled()) {
        finish(id);
        return;
      }
      let run = runs.get(id);
      if (!run) {
        // Switched on part-way: the graph follows the meeting from here.
        run = createRun(recording);
        runs.set(id, run);
        void run
          .agentsOf()
          .catch((error) => console.error("Could not bind live meeting agents", error));
      }
      run.add(caption);
    },
    ended(recording) {
      finish(recording.session.id);
    },
  };

  return {
    observer,
    agentsForRecording(occurrenceId: number) {
      return (
        [...runs.values()].find((run) => run.occurrenceId === occurrenceId)?.agentsOf() ??
        openAgents(occurrenceId, true)
      );
    },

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
