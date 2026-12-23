import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "../../caption-handlers";

export const Route = createFileRoute("/api/meetings")({
  server: {
    handlers: {
      GET: ({ request }) => captionHandlers.occurrences(request),
      POST: ({ request }) => captionHandlers.arrangeOccurrence(request),
    },
  },
});
