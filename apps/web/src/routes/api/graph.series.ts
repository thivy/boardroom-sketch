import { createFileRoute } from "@tanstack/react-router";
import { graphHandlers, reviewThemes } from "@app/web/graph-handlers";

export const Route = createFileRoute("/api/graph/series")({
  server: {
    handlers: {
      GET: ({ request }) => graphHandlers.series(request),
      POST: ({ request }) => graphHandlers.unrelated(request),
      PATCH: ({ request }) => reviewThemes(request),
    },
  },
});
