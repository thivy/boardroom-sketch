import { createFileRoute } from "@tanstack/react-router";
import { sceneHandler } from "@app/web/visual-note-handlers";

export const Route = createFileRoute("/api/visual-notes/scene")({
  server: {
    handlers: {
      GET: ({ request }) => sceneHandler(request),
      PUT: ({ request }) => sceneHandler(request),
    },
  },
});
