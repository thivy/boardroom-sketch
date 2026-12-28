import type { OpenAgents } from "@app/agents";
import {
  captionKey,
  AccountError,
  ModelUnavailableError,
  speakerKey,
  type GraphBuildStatus,
  type GraphStore,
  type OccurrenceCaption,
  type PipelineLog,
  type TranscriptStore,
} from "@app/contracts";
import { EXTRACT_MAX_TURNS, extractTurns } from "@app/features/graph/server/extraction";
import type { BoardEngine } from "@app/features/graph/server/board";
import { reviewGraph } from "@app/features/graph/server/review";
import { turnsFromCaptions, type Turn } from "@app/features/graph/server/turns";

/** A request the builder will not carry out, with the HTTP status that suits it. */
export class BuildError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "BuildError";
    this.status = status;
    this.code = code;
  }
}

/** About this much text at most per extraction call. */
const MAX_BATCH_CHARS = 6_000;
/** A transcript needing more calls than this is refused. */
const MAX_BATCHES = 300;
/** A long meeting is looked across every so often, so later batches see settled statuses. */
const CONNECT_EVERY = 6;
/** Teams can show recent lines again when a recording is restarted; this many are compared. */
const RESTART_LINES = 25;

export type GraphBuilderOptions = {
  board?: BoardEngine;
  graph: GraphStore;
  log: PipelineLog;
  /** Binds agents to the account in use when the build starts. */
  openAgents: OpenAgents<"extract" | "connect" | "wrapUp">;
  transcripts: TranscriptStore;
  /** `rootId`s of ideas that something outside the graph depends on, such as prototypes. */
  keepRoots: (occurrenceId: number) => Promise<string[]>;
  /** The new version is complete and in use. */
  onBuilt?: (built: { occurrenceId: number; graphId: number }) => void;
};

type Job = { status: Omit<GraphBuildStatus, "nodes">; graphId: number; stop: AbortController };

/** Groups turns into the batches sent to the model: not too many turns, not too much text. */
function batchesOf(turns: Turn[]): Turn[][] {
  const batches: Turn[][] = [];
  let current: Turn[] = [];
  let chars = 0;
  for (const turn of turns) {
    const size = turn.lines.reduce((sum, line) => sum + line.text.length, 0);
    const full = current.length >= EXTRACT_MAX_TURNS || chars + size > MAX_BATCH_CHARS;
    if (current.length > 0 && full) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(turn);
    chars += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/** Leaves out lines at the start of a recording that the one before it already has. */
export function withoutRepeats(captions: readonly OccurrenceCaption[]): OccurrenceCaption[] {
  const kept: OccurrenceCaption[] = [];
  let before: Set<string> = new Set();
  let session = captions[0]?.sessionId;
  let startOfSession = 0;
  const said = (caption: OccurrenceCaption) =>
    `${speakerKey(caption)}|${caption.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()}`;
  for (const caption of captions) {
    if (caption.sessionId !== session) {
      session = caption.sessionId;
      before = new Set(kept.slice(-RESTART_LINES).map(said));
      startOfSession = kept.length;
    }
    if (kept.length - startOfSession < RESTART_LINES && before.has(said(caption))) continue;
    kept.push(caption);
  }
  return kept;
}

/** An occurrence's turns across all its recordings. */
export function turnsOfOccurrence(captions: readonly OccurrenceCaption[]): Turn[] {
  const sessions = Map.groupBy(withoutRepeats(captions), (caption) => caption.sessionId);
  return [...sessions].flatMap(([sessionId, lines]) => turnsFromCaptions(sessionId, lines));
}

/**
 * Builds an occurrence's graph from its saved transcript: its turns are read in order, a few at a time,
 * through the same Extract step the live pipeline uses, then looked across and reviewed. It fills a new
 * version beside the current one, which stays in use until the new one is complete. There is no Triage
 * here, since with nobody waiting it would cost one call per turn to save a fraction of the others.
 */
export function createGraphBuilder(options: GraphBuilderOptions) {
  const { graph, log, openAgents, transcripts, keepRoots, onBuilt } = options;
  const jobs = new Map<number, Job>();

  const current = async (occurrenceId: number) =>
    (await graph.listGraphs(occurrenceId)).find((version) => version.state === "current");

  async function run(
    job: Job,
    batches: Turn[][],
    turns: Turn[],
    agents: Awaited<ReturnType<typeof openAgents>>,
    work?: ReturnType<BoardEngine["build"]>,
  ) {
    const { status, graphId, stop } = job;
    const { occurrenceId } = status;
    const deps = { graph, log, agents, occurrenceId, graphId };
    let consecutive = 0;

    /** Tries a step twice. Returns whether it worked, unless the build was stopped. */
    async function attempt(
      step: string,
      execute: () => Promise<{ accepted: number; rejected: number }>,
    ) {
      let lastError = "";
      for (let tries = 1; tries <= 2 && !stop.signal.aborted; tries++) {
        try {
          const result = await execute();
          status.accepted += result.accepted;
          status.rejected += result.rejected;
          status.batches++;
          consecutive = 0;
          return;
        } catch (error) {
          if (stop.signal.aborted) return;
          if (error instanceof ModelUnavailableError || error instanceof AccountError) throw error;
          lastError = error instanceof Error ? error.message : String(error);
          if (work) break;
          await log
            .record(occurrenceId, "error", { step, message: lastError, attempt: tries })
            .catch(() => {});
        }
      }
      if (stop.signal.aborted) return;
      status.batches++;
      status.failedBatches++;
      if (++consecutive >= 3) {
        throw new Error(`Copilot could not be used three times in a row. ${lastError}`);
      }
    }

    try {
      for (const [index, batch] of batches.entries()) {
        if (stop.signal.aborted) break;
        status.step = "reading";
        await attempt(
          "build",
          () => work?.run("extract", batch) ?? extractTurns(deps, batch, [], stop.signal),
        );
        status.processed += batch.length;
        const more = batches.length - index - 1;
        if ((index + 1) % CONNECT_EVERY === 0 && more >= 2 && !stop.signal.aborted) {
          status.step = "linking";
          const recent = batches.slice(index + 1 - CONNECT_EVERY, index + 1).flat();
          await attempt(
            "connect",
            () => work?.run("connect", recent) ?? reviewGraph(deps, "connect", recent, stop.signal),
          );
        }
      }
      if (!stop.signal.aborted) {
        status.step = "reviewing";
        await attempt(
          "wrap_up",
          () => work?.run("wrap_up", turns) ?? reviewGraph(deps, "wrap_up", turns, stop.signal),
        );
      }
      status.state = stop.signal.aborted ? "cancelled" : "done";
    } catch (error) {
      status.state = "failed";
      status.error = error instanceof Error ? error.message : String(error);
    }

    work?.close();
    // An unfinished version is only worth keeping when there was nothing before it.
    const before = await current(occurrenceId);
    if (status.state === "done" || !before || before.nodes === 0) await graph.makeCurrent(graphId);
    else await graph.discardVersion(graphId);
    status.finishedAt = Date.now();
    if (status.state === "done") onBuilt?.({ occurrenceId, graphId });
  }

  return {
    /**
     * Starts building. Refuses when the occurrence is still being recorded, when a build for it is
     * already going, or when its transcript is empty or too long.
     */
    async start(occurrenceId: number): Promise<GraphBuildStatus> {
      const transcript = await transcripts.getOccurrence(occurrenceId);
      if (!transcript) throw new BuildError(404, "No such meeting");
      if (transcript.occurrence.endedAt === null) {
        throw new BuildError(409, "This meeting is still being recorded.", "recording");
      }
      if (jobs.get(occurrenceId)?.status.state === "running") {
        throw new BuildError(409, "This meeting is already being read.", "running");
      }
      const turns = turnsOfOccurrence(transcript.captions);
      if (turns.length === 0) throw new BuildError(422, "Nothing was said in this meeting.");
      const batches = batchesOf(turns);
      if (batches.length > MAX_BATCHES) {
        throw new BuildError(413, "This meeting is too long to read in one go.");
      }

      const account = await options.board?.account();
      const agents = await openAgents(occurrenceId);
      const { id: graphId } = await graph.startVersion(occurrenceId, {
        keepRoots: await keepRoots(occurrenceId),
      });
      const job: Job = {
        graphId,
        stop: new AbortController(),
        status: {
          occurrenceId,
          graphId,
          state: "running",
          step: "reading",
          turns: turns.length,
          processed: 0,
          batches: 0,
          failedBatches: 0,
          accepted: 0,
          rejected: 0,
          expectedCalls: expectedCalls(batches.length),
          startedAt: Date.now(),
        },
      };
      jobs.set(occurrenceId, job);
      const work = account
        ? options.board?.build(
            { occurrenceId, graphId, account, sessionId: turns[0].sessionId },
            agents,
            job.stop.signal,
          )
        : undefined;
      void run(job, batches, turns, agents, work);
      return { ...job.status, nodes: 0 };
    },

    /** Where a build is, or `idle` with what one would take. */
    async status(occurrenceId: number): Promise<GraphBuildStatus> {
      const job = jobs.get(occurrenceId);
      if (job) {
        const id = job.status.state === "running" ? job.graphId : undefined;
        const versions = await graph.listGraphs(occurrenceId);
        const shown = versions.find((item) => (id ? item.id === id : item.state === "current"));
        return { ...job.status, nodes: shown?.nodes ?? 0 };
      }
      const transcript = await transcripts.getOccurrence(occurrenceId);
      const turns = transcript ? turnsOfOccurrence(transcript.captions) : [];
      return {
        occurrenceId,
        state: "idle",
        turns: turns.length,
        processed: 0,
        batches: 0,
        failedBatches: 0,
        accepted: 0,
        rejected: 0,
        expectedCalls: turns.length > 0 ? expectedCalls(batchesOf(turns).length) : 0,
        nodes: (await current(occurrenceId))?.nodes ?? 0,
      };
    },

    /** The version being built, if one is. */
    building: (occurrenceId: number) => {
      const job = jobs.get(occurrenceId);
      return job?.status.state === "running" ? job.graphId : undefined;
    },

    /** Stops a running build after the call in flight; the version before it stays in use. */
    cancel(occurrenceId: number): boolean {
      const job = jobs.get(occurrenceId);
      if (!job || job.status.state !== "running") return false;
      job.stop.abort();
      return true;
    },
  };
}

const expectedCalls = (batches: number) => batches + Math.floor(batches / CONNECT_EVERY) + 1;

export const lineKeys = (turns: readonly Turn[]) =>
  turns.flatMap((turn) => turn.lines.map((line) => captionKey(turn.sessionId, line.id)));

export type GraphBuilder = ReturnType<typeof createGraphBuilder>;
