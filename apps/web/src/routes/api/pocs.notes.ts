import { createFileRoute } from "@tanstack/react-router";
import { pocHandlers } from "../../poc-handlers";

export const Route = createFileRoute("/api/pocs/notes")({
  server: {
    handlers: {
      GET: ({ request }) => pocHandlers.noteOptions(request),
      POST: ({ request }) => pocHandlers.noteAction(request),
    },
  },
});
