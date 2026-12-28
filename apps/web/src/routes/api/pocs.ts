import { createFileRoute } from "@tanstack/react-router";
import { pocHandlers } from "@app/web/poc-handlers";

export const Route = createFileRoute("/api/pocs")({
  server: {
    handlers: {
      GET: ({ request }) => pocHandlers.list(request),
      POST: ({ request }) => pocHandlers.build(request),
      PATCH: ({ request }) => pocHandlers.act(request),
      DELETE: ({ request }) => pocHandlers.remove(request),
    },
  },
});
