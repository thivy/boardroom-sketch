import { createFileRoute } from "@tanstack/react-router";
import { workspaceHandlers } from "../../workspace-handlers";

export const Route = createFileRoute("/api/workspaces/meetings")({
  server: {
    handlers: {
      POST: ({ request }) => workspaceHandlers.addMeeting(request),
      DELETE: ({ request }) => workspaceHandlers.removeMeeting(request),
    },
  },
});
