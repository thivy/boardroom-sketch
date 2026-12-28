import { createFileRoute } from "@tanstack/react-router";
import { visualReadHandler } from "@app/web/visual-read-handlers";

export const Route = createFileRoute("/api/visual-notes/read")({
  server: {
    handlers: {
      POST: ({ request }) => visualReadHandler(request),
    },
  },
});
