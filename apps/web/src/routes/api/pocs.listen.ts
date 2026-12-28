import { createFileRoute } from "@tanstack/react-router";
import { pocHandlers } from "@app/web/poc-handlers";

export const Route = createFileRoute("/api/pocs/listen")({
  server: {
    handlers: {
      POST: ({ request }) => pocHandlers.listen(request),
    },
  },
});
