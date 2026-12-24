import { noteAction, noteOptions } from "./note-handlers";
import {
  actOnPoc,
  behindPoc,
  buildPoc,
  downloadPoc,
  listPocs,
  listenForChanges,
  removePoc,
  reportTest,
  viewPoc,
  type PocHandlerDeps,
} from "./poc-handlers";

/** Composes the prototype endpoints into plain `(Request) => Response` handlers. */
export function createPocHandlers(deps: PocHandlerDeps) {
  return {
    noteOptions: (request: Request) => noteOptions(request, deps),
    noteAction: (request: Request) => noteAction(request, deps),
    list: (request: Request) => listPocs(request, deps),
    build: (request: Request) => buildPoc(request, deps),
    act: (request: Request) => actOnPoc(request, deps),
    remove: (request: Request) => removePoc(request, deps),
    test: (request: Request) => reportTest(request, deps),
    view: (request: Request) => viewPoc(request, deps),
    download: (request: Request) => downloadPoc(request, deps),
    behind: (request: Request) => behindPoc(request, deps),
    listen: (request: Request) => listenForChanges(request, deps),
  };
}
