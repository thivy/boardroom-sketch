import type { WorkspaceStore } from "@app/contracts";
import {
  addMeeting,
  createWorkspace,
  getWorkspace,
  listWorkspaces,
  removeMeeting,
  removeWorkspace,
  renameWorkspace,
} from "./workspace-handlers";

/** Composes the workspace endpoint groups into plain `(Request) => Response` handlers. */
export function createWorkspaceHandlers(store: WorkspaceStore) {
  return {
    list: () => listWorkspaces(store),
    get: (request: Request) => getWorkspace(request, store),
    create: (request: Request) => createWorkspace(request, store),
    rename: (request: Request) => renameWorkspace(request, store),
    remove: (request: Request) => removeWorkspace(request, store),
    addMeeting: (request: Request) => addMeeting(request, store),
    removeMeeting: (request: Request) => removeMeeting(request, store),
  };
}
