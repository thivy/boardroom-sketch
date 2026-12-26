import { listPages, openActions, search, type LibraryDeps } from "./library-handlers";

/** Composes the endpoints that read across every meeting. */
export function createLibraryHandlers(deps: LibraryDeps) {
  return {
    pages: (request: Request) => listPages(request, deps),
    search: (request: Request) => search(request, deps),
    actions: () => openActions(deps),
  };
}
