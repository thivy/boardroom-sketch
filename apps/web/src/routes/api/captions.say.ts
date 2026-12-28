import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "@app/web/caption-handlers";

export const Route = createFileRoute("/api/captions/say")({
  server: {
    handlers: {
      POST: ({ request }) => captionHandlers.say(request),
    },
  },
});
