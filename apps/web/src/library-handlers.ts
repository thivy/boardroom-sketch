import { createLibraryHandlers } from "@app/features/sketchbook/server";
import { graphStore, libraryStore, transcriptStore } from "./storage";

export const libraryHandlers = createLibraryHandlers({
  library: libraryStore,
  transcripts: transcriptStore,
  graph: graphStore,
});
