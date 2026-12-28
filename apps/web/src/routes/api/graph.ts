import { createFileRoute } from "@tanstack/react-router";
import { graphHandlers } from "@app/web/graph-handlers";

export const Route = createFileRoute("/api/graph")({
  server: {
    handlers: {
      GET: ({ request }) => graphHandlers.graph(request),
      PUT: ({ request }) => graphHandlers.useVersion(request),
    },
  },
});
