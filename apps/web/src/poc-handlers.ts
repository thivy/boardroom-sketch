import { createPocHandlers, createWorkshop } from "@app/features/pocs/server";
import { openCodeModel, openModel } from "./settings-handlers";
import { graphStore, pocStore, settingsStore, transcriptStore, visualNoteStore } from "./storage";

const shared = {
  pocs: pocStore,
  notes: visualNoteStore,
  graph: graphStore,
  transcripts: transcriptStore,
  settings: settingsStore,
  openModel,
};

const workshop = createWorkshop({ ...shared, openCodeModel });

export const pocHandlers = createPocHandlers({ ...shared, workshop });

// The graph tells it about new ideas; see graph-handlers.ts.
export const pocIdeas = workshop.observer;
