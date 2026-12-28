import type { OpenAgents } from "@app/agents";
import type { SeriesStore, TranscriptStore } from "@app/contracts";
import { buildCancel, buildStart, buildStatus } from "@app/features/graph/server/build-handlers";
import { editGraph } from "@app/features/graph/server/edit-handlers";
import {
  getGraph,
  getHistory,
  listEvents,
  useVersion,
  type GraphReads,
} from "@app/features/graph/server/graph-handlers";
import { liveStatus, liveUpdate } from "@app/features/graph/server/live-handlers";
import { getSeries, markUnrelated } from "@app/features/graph/server/series-handlers";
import { nudgeThought } from "@app/features/graph/server/thought-handlers";

export type GraphHandlerDeps = GraphReads & {
  transcripts: TranscriptStore;
  series: SeriesStore;
  openAgents: OpenAgents<"nudge">;
};

/** Composes the graph endpoint groups into plain `(Request) => Response` handlers. */
export function createGraphHandlers(deps: GraphHandlerDeps) {
  const { graph, log, builder, liveGraph, transcripts, series, openAgents } = deps;
  const { enabled } = liveGraph;
  return {
    graph: (request: Request) => getGraph(request, deps),
    useVersion: (request: Request) => useVersion(request, graph),
    history: (request: Request) => getHistory(request, graph),
    events: (request: Request) => listEvents(request, log),
    edit: (request: Request) => editGraph(request, graph),
    liveStatus: () => liveStatus(liveGraph),
    liveUpdate: (request: Request) => liveUpdate(request, liveGraph, openAgents),
    buildStatus: (request: Request) => buildStatus(request, builder),
    buildStart: (request: Request) => buildStart(request, builder),
    buildCancel: (request: Request) => buildCancel(request, builder),
    nudge: (request: Request) =>
      nudgeThought(request, {
        graph,
        transcripts,
        openAgents: deps.pipeline.agentsForRecording,
        enabled,
      }),
    series: (request: Request) => getSeries(request, series, transcripts),
    unrelated: (request: Request) => markUnrelated(request, series),
  };
}
