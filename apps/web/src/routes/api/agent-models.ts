import { createFileRoute } from "@tanstack/react-router";
import { modelHandler } from "@app/web/settings-handlers";

export const Route = createFileRoute("/api/agent-models")({
  server: {
    handlers: {
      GET: ({ request }) => modelHandler(request),
      PUT: ({ request }) => modelHandler(request),
    },
  },
});
