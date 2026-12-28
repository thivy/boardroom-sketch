import { createFileRoute } from "@tanstack/react-router";
import { settingsHandlers } from "@app/web/settings-handlers";

export const Route = createFileRoute("/api/preferences")({
  server: {
    handlers: {
      GET: () => settingsHandlers.preferences(),
      PATCH: ({ request }) => settingsHandlers.updatePreferences(request),
    },
  },
});
