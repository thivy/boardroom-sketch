import { createFileRoute } from "@tanstack/react-router";
import { settingsHandlers } from "@app/web/settings-handlers";

export const Route = createFileRoute("/api/accounts")({
  server: {
    handlers: {
      GET: ({ request }) => settingsHandlers.accounts(request),
      POST: ({ request }) => settingsHandlers.checkAccounts(request),
      PUT: ({ request }) => settingsHandlers.chooseAccount(request),
    },
  },
});
