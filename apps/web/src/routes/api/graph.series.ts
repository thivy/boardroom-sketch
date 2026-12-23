import { createFileRoute } from "@tanstack/react-router";
import { graphHandlers } from "../../graph-handlers";

export const Route = createFileRoute("/api/graph/series")({
  server: {
    handlers: {
      GET: ({ request }) => graphHandlers.series(request),
      POST: ({ request }) => graphHandlers.unrelated(request),
    },
  },
});
