import { createPocHandlers, createWorkshop } from "@app/features/pocs/server";
import { agentsFor } from "@app/agents/copilot";
import { activeAccount, openAgents } from "./settings-handlers";
import { graphStore, pocStore, settingsStore, transcriptStore, visualNoteStore } from "./storage";

const shared = {
  pocs: pocStore,
  notes: visualNoteStore,
  graph: graphStore,
  transcripts: transcriptStore,
  settings: settingsStore,
  openAgents,
};

const workshop = createWorkshop({ ...shared, activeAccount, agentsFor });

export const pocHandlers = createPocHandlers({ ...shared, workshop });

// The graph tells it about new ideas; see graph-handlers.ts.
export const pocIdeas = workshop.observer;
