import { createLibraryHandlers } from "@app/features/sketchbook/server";
import { libraryStore } from "@app/web/storage";

export const libraryHandlers = createLibraryHandlers({
  library: libraryStore,
});
