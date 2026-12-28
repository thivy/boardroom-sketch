import { createFileRoute } from "@tanstack/react-router";
import { noteHandlers } from "@app/web/visual-note-handlers";

export const Route = createFileRoute("/api/visual-notes")({
  server: {
    handlers: {
      GET: () => noteHandlers.list(),
      POST: ({ request }) => noteHandlers.save(request),
      PATCH: ({ request }) => noteHandlers.analyse(request),
      DELETE: ({ request }) => noteHandlers.remove(request),
    },
  },
});
