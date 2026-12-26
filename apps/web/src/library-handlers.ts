import { createLibraryHandlers } from "@app/features/sketchbook/server";
import { libraryStore } from "./storage";

export const libraryHandlers = createLibraryHandlers({
  library: libraryStore,
});
