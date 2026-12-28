import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "@app/web/caption-handlers";

export const Route = createFileRoute("/api/captions/discover")({
  server: {
    handlers: {
      GET: () => captionHandlers.discover(),
    },
  },
});
