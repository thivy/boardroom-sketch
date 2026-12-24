import { createFileRoute } from "@tanstack/react-router";
import { visualReadHandler } from "../../visual-read-handlers";

export const Route = createFileRoute("/api/visual-notes/read")({
  server: {
    handlers: {
      POST: ({ request }) => visualReadHandler(request),
    },
  },
});
