import { createFileRoute } from "@tanstack/react-router";
import { graphHandlers } from "@app/web/graph-handlers";

export const Route = createFileRoute("/api/graph/nudge")({
  server: {
    handlers: {
      POST: ({ request }) => graphHandlers.nudge(request),
    },
  },
});
