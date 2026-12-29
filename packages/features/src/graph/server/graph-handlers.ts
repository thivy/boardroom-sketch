import {
  GraphRuleError,
  PIPELINE_EVENT_KINDS,
  type GraphBuildStatus,
  type GraphMoment,
  type GraphQuote,
  type GraphStore,
  type GraphVersion,
  type LiveGraphStatus,
  type MeetingGraph,
  type PipelineEventKind,
  type PipelineLog,
} from "@app/contracts";
import {
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";
import type { GraphBuilder } from "@app/features/graph/server/build";
import type { LiveGraphSwitch } from "@app/features/graph/server/live-graph-switch";
import type { GraphPipeline } from "@app/features/graph/server/pipeline";

/** Everything the meeting screen draws from, in one answer, so no part of it is ahead of another. */
export type GraphView = {
  occurrenceId: number;
  /** The version shown: the current one, or the one being built when there is nothing else yet. */
  version: GraphVersion | null;
  versions: GraphVersion[];
  graph: MeetingGraph | null;
  /** Every line behind every item, each once. */
  quotes: GraphQuote[];
  moments: GraphMoment[];
  live: LiveGraphStatus;
  build: GraphBuildStatus;
};

export type GraphReads = {
  graph: GraphStore;
  log: PipelineLog;
  builder: GraphBuilder;
  pipeline: GraphPipeline;
  liveGraph: LiveGraphSwitch;
};

const IDLE: Omit<LiveGraphStatus, "state"> = {
  since: null,
  collecting: false,
  waiting: 0,
  waitingSince: null,
  read: [],
  error: null,
};

/** `GET ?occurrence=<id>[&version=<graph id>]`: the graph with its quotes, and how the work on it is going. */
export async function getGraph(request: Request, deps: GraphReads): Promise<Response> {
  const { graph, builder, pipeline } = deps;
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);

  const versions = await graph.listGraphs(occurrenceId);
  const asked = idParam(request, "version");
  const current = versions.find((version) => version.state === "current");
  const building = versions.find((version) => version.id === builder.building(occurrenceId));
  const version =
    versions.find((item) => item.id === asked) ??
    (building && (!current || current.nodes === 0) ? building : current) ??
    null;
  return json({
    occurrenceId,
    version,
    versions: versions.filter((item) => item.state !== "building"),
    graph: version ? await graph.getGraph(version.id) : null,
    quotes: version ? await graph.quotes(version.id) : [],
    moments: version ? await graph.moments(version.id) : [],
    live: pipeline.status(occurrenceId) ?? { ...IDLE, state: "off" },
    build: await builder.status(occurrenceId),
  } satisfies GraphView);
}

/** `PUT { graphId }`: goes back to an earlier version, or forward again. */
export async function useVersion(request: Request, graph: GraphStore): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { graphId } = await readJson<{ graphId: number }>(request);
  if (!Number.isInteger(graphId)) return json({ error: "Missing graphId" }, 400);
  try {
    return json(await graph.makeCurrent(graphId!));
  } catch (error) {
    if (error instanceof GraphRuleError) return json({ error: error.message }, 404);
    throw error;
  }
}

/** `GET ?node=<id>` or `?edge=<id>`: what happened to a node or an edge, with the quotes behind it. */
export async function getHistory(request: Request, graph: GraphStore): Promise<Response> {
  const nodeId = queryParam(request, "node");
  const edgeId = queryParam(request, "edge");
  if (!nodeId && !edgeId) return json({ error: "Give node or edge" }, 400);
  try {
    return json(await graph.history(nodeId ? { nodeId } : { edgeId: edgeId! }));
  } catch (error) {
    if (error instanceof GraphRuleError && error.code === "not_found") {
      return json({ error: error.message }, 404);
    }
    throw error;
  }
}

/** `GET ?occurrence=<id>[&kind=<kind>][&limit=<n>]`: what the pipeline did and decided. */
export async function listEvents(request: Request, log: PipelineLog): Promise<Response> {
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);
  const kind = queryParam(request, "kind");
  const version = idParam(request, "version");
  if (version !== undefined) {
    const events = await log.list(occurrenceId, { limit: 5000 });
    const uses = new Map<string, unknown>();
    for (const { kind, detail } of events) {
      if (detail.graphId === version && detail.modelUse)
        uses.set(`${kind}:${detail.model}`, detail.modelUse);
    }
    return json([...uses.values()]);
  }
  if (kind !== null && !(PIPELINE_EVENT_KINDS as readonly string[]).includes(kind)) {
    return json({ error: "Bad kind" }, 400);
  }
  const limit = idParam(request, "limit") ?? 500;
  return json(
    await log.list(occurrenceId, {
      kind: (kind as PipelineEventKind | null) ?? undefined,
      limit: Math.min(limit, 5_000),
    }),
  );
}
