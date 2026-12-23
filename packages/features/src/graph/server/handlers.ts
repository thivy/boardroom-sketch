import type { SeriesStore, StructuredModel, TranscriptStore } from "@app/contracts";
import { buildCancel, buildStart, buildStatus } from "./build-handlers";
import { editGraph } from "./edit-handlers";
import { getGraph, getHistory, listEvents, useVersion, type GraphReads } from "./graph-handlers";
import { liveStatus, liveUpdate } from "./live-handlers";
import { getSeries, markUnrelated } from "./series-handlers";
import { nudgeThought, previewThought } from "./thought-handlers";

export type GraphHandlerDeps = GraphReads & {
  transcripts: TranscriptStore;
  series: SeriesStore;
  openModel: () => Promise<StructuredModel>;
};

/** Composes the graph endpoint groups into plain `(Request) => Response` handlers. */
export function createGraphHandlers(deps: GraphHandlerDeps) {
  const { graph, log, builder, liveGraph, transcripts, series, openModel } = deps;
  const { enabled } = liveGraph;
  return {
    graph: (request: Request) => getGraph(request, deps),
    useVersion: (request: Request) => useVersion(request, graph),
    history: (request: Request) => getHistory(request, graph),
    events: (request: Request) => listEvents(request, log),
    edit: (request: Request) => editGraph(request, graph),
    liveStatus: () => liveStatus(liveGraph),
    liveUpdate: (request: Request) => liveUpdate(request, liveGraph, openModel),
    buildStatus: (request: Request) => buildStatus(request, builder),
    buildStart: (request: Request) => buildStart(request, builder),
    buildCancel: (request: Request) => buildCancel(request, builder),
    preview: (request: Request) => previewThought(request, openModel),
    nudge: (request: Request) => nudgeThought(request, { graph, transcripts, openModel, enabled }),
    series: (request: Request) => getSeries(request, series, transcripts),
    unrelated: (request: Request) => markUnrelated(request, series),
  };
}
