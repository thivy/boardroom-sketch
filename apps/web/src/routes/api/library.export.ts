import { createFileRoute } from "@tanstack/react-router";
import { libraryHandlers } from "../../library-handlers";

export const Route = createFileRoute("/api/library/export")({
  server: {
    handlers: {
      GET: ({ request }) => libraryHandlers.exportMeeting(request),
    },
  },
});
