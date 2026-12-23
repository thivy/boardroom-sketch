import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "../../caption-handlers";

export const Route = createFileRoute("/api/meetings/line")({
  server: {
    handlers: {
      GET: ({ request }) => captionHandlers.previewRemoval(request),
      DELETE: ({ request }) => captionHandlers.removeLine(request),
    },
  },
});
