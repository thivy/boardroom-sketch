import { createFileRoute } from "@tanstack/react-router";
import { graphHandlers } from "@app/web/graph-handlers";

export const Route = createFileRoute("/api/graph/live")({
  server: {
    handlers: {
      GET: () => graphHandlers.liveStatus(),
      PUT: ({ request }) => graphHandlers.liveUpdate(request),
    },
  },
});
