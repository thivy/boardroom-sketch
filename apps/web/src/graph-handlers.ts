import {
  createAgentBoard,
  createGraphBuilder,
  createGraphHandlers,
  createGraphPipeline,
  createLiveGraphSwitch,
  createSeriesKeeper,
  createThemeReview,
} from "@app/features/graph/server";
import { pocIdeas } from "@app/web/poc-handlers";
import { activeAccount, agentsFor, openAgents } from "@app/web/settings-handlers";
import {
  graphStore,
  boardStore,
  pipelineLog,
  pocStore,
  seriesStore,
  settingsStore,
  transcriptStore,
} from "@app/web/storage";

const shared = {
  graph: graphStore,
  log: pipelineLog,
  transcripts: transcriptStore,
  openAgents,
};

// Both follow the graph as it grows: one looks for the same topics in earlier meetings, the other for
// ideas worth a prototype.
const followers = [createSeriesKeeper({ ...shared, series: seriesStore }), pocIdeas];
export const reviewThemes = createThemeReview({ ...shared, series: seriesStore }, activeAccount);

const liveGraph = createLiveGraphSwitch(settingsStore);
const board = createAgentBoard({
  ...shared,
  board: boardStore,
  active: activeAccount,
  enabled: liveGraph.enabled,
  agentsFor: (who, id, live) => agentsFor(who, id, undefined, live),
  changed: (occurrenceId, graphId) =>
    followers.forEach((f) => f.changed({ occurrenceId, graphId, live: true })),
});
void liveGraph.get().then(() => board.resume());

// Reads a saved meeting when somebody asks, whatever the live graph switch says.
const builder = createGraphBuilder({
  ...shared,
  board,
  keepRoots: async (occurrenceId) => {
    const [built, ideas] = await Promise.all([
      pocStore.list({ occurrenceId }),
      pocStore.suggestions(occurrenceId),
    ]);
    return [
      ...new Set([
        ...built.flatMap((poc) => poc.ideas),
        ...ideas.filter((idea) => idea.verdict !== "no").map((idea) => idea.rootId),
      ]),
    ];
  },
  onBuilt: (built) => followers.forEach((follower) => follower.settled(built)),
});

// Building the graph while a meeting is recorded sends what is said to Copilot, so it is off until the
// person has agreed to that once.
const pipeline = createGraphPipeline({
  ...shared,
  board,
  enabled: liveGraph.enabled,
  ideas: followers,
});

export const graphHandlers = createGraphHandlers({
  ...shared,
  series: seriesStore,
  builder,
  pipeline,
  liveGraph,
});

export const recordingObservers = [pipeline.observer];
export const boardHandler = (request: Request) => board.handle(request, builder.building);
