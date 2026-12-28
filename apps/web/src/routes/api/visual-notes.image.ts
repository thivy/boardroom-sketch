import { createFileRoute } from "@tanstack/react-router";
import { noteHandlers } from "@app/web/visual-note-handlers";

export const Route = createFileRoute("/api/visual-notes/image")({
  server: { handlers: { GET: ({ request }) => noteHandlers.image(request) } },
});
