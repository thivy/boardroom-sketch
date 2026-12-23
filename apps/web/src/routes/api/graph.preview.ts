import { createFileRoute } from "@tanstack/react-router";
import { graphHandlers } from "../../graph-handlers";

export const Route = createFileRoute("/api/graph/preview")({
  server: {
    handlers: {
      POST: ({ request }) => graphHandlers.preview(request),
    },
  },
});
