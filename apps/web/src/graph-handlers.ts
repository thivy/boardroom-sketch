import {
  createGraphBuilder,
  createGraphHandlers,
  createGraphPipeline,
  createLiveGraphSwitch,
  createSeriesKeeper,
} from "@app/features/graph/server";
import { pocIdeas } from "./poc-handlers";
import { openAgents } from "./settings-handlers";
import {
  graphStore,
  pipelineLog,
  pocStore,
  seriesStore,
  settingsStore,
  transcriptStore,
} from "./storage";

const shared = {
  graph: graphStore,
  log: pipelineLog,
  transcripts: transcriptStore,
  openAgents,
};

// Both follow the graph as it grows: one looks for the same topics in earlier meetings, the other for
// ideas worth a prototype.
const followers = [createSeriesKeeper({ ...shared, series: seriesStore }), pocIdeas];

// Reads a saved meeting when somebody asks, whatever the live graph switch says.
const builder = createGraphBuilder({
  ...shared,
  keepRoots: async (occurrenceId) =>
    (await pocStore.list({ occurrenceId })).flatMap((poc) => poc.ideas),
  onBuilt: (built) => followers.forEach((follower) => follower.settled(built)),
});

// Building the graph while a meeting is recorded sends what is said to Copilot, so it is off until the
// person has agreed to that once.
const liveGraph = createLiveGraphSwitch(settingsStore);

const pipeline = createGraphPipeline({
  ...shared,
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
