import { createFileRoute } from "@tanstack/react-router";
import { modelHandler } from "../../settings-handlers";

export const Route = createFileRoute("/api/agent-models")({
  server: {
    handlers: {
      GET: ({ request }) => modelHandler(request),
      PUT: ({ request }) => modelHandler(request),
    },
  },
});
