import { createFileRoute } from "@tanstack/react-router";
import { libraryHandlers } from "@app/web/library-handlers";

export const Route = createFileRoute("/api/library")({
  server: {
    handlers: {
      GET: ({ request }) => libraryHandlers.pages(request),
    },
  },
});
