import {
  exportMeeting,
  listPages,
  openActions,
  search,
  type LibraryDeps,
} from "./library-handlers";

/** Composes the endpoints that read across every meeting. */
export function createLibraryHandlers(deps: LibraryDeps) {
  return {
    pages: () => listPages(deps),
    search: (request: Request) => search(request, deps),
    actions: () => openActions(deps),
    exportMeeting: (request: Request) => exportMeeting(request, deps),
  };
}
