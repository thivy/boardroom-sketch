import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "@app/web/caption-handlers";

export const Route = createFileRoute("/api/meetings/import")({
  server: { handlers: { POST: ({ request }) => captionHandlers.importTranscript(request) } },
});
