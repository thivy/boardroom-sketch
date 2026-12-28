import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "@app/web/caption-handlers";

export const Route = createFileRoute("/api/meetings/item")({
  server: {
    handlers: {
      GET: ({ request }) => captionHandlers.occurrence(request),
      POST: ({ request }) => captionHandlers.createEmpty(request),
      PATCH: ({ request }) => captionHandlers.updateOccurrence(request),
      DELETE: ({ request }) => captionHandlers.deleteOccurrence(request),
    },
  },
});
