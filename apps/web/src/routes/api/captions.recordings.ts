import { createFileRoute } from "@tanstack/react-router";
import { captionHandlers } from "@app/web/caption-handlers";

export const Route = createFileRoute("/api/captions/recordings")({
  server: {
    handlers: {
      GET: () => captionHandlers.recordings(),
      POST: ({ request }) => captionHandlers.startRecording(request),
      PATCH: ({ request }) => captionHandlers.pauseRecording(request),
      DELETE: ({ request }) => captionHandlers.stopRecording(request),
    },
  },
});
