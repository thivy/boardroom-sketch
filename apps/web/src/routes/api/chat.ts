import { createFileRoute } from "@tanstack/react-router";
import { chatHandlers } from "@app/web/chat-handlers";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      GET: ({ request }) => chatHandlers.messages(request),
      POST: ({ request }) => chatHandlers.send(request),
      DELETE: ({ request }) => chatHandlers.clear(request),
    },
  },
});
