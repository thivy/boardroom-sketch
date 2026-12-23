import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "../../caption-handlers";

export const Route = createFileRoute("/api/meetings/item")({
  server: {
    handlers: {
      GET: ({ request }) => captionHandlers.occurrence(request),
      PATCH: ({ request }) => captionHandlers.updateOccurrence(request),
      DELETE: ({ request }) => captionHandlers.deleteOccurrence(request),
    },
  },
});
