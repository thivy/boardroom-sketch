import { createFileRoute } from "@tanstack/react-router";
import { boardHandler } from "../../graph-handlers";

export const Route = createFileRoute("/api/agent-board")({
  server: {
    handlers: {
      GET: ({ request }) => boardHandler(request),
      POST: ({ request }) => boardHandler(request),
    },
  },
});
