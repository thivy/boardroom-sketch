import { createFileRoute } from "@tanstack/react-router";
import { pocHandlers } from "@app/web/poc-handlers";

export const Route = createFileRoute("/api/pocs/download")({
  server: {
    handlers: {
      GET: ({ request }) => pocHandlers.download(request),
    },
  },
});
