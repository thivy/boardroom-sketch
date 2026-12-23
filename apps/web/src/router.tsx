import { TroublePage } from "@app/features/app-shell";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, Link } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  // One client per request: on the server a shared one would carry a visitor's data to the next.
  // A non-zero staleTime keeps data fetched on the server from being fetched again on hydration.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 30 * 60_000,
        // The app's own server said no, and it will say so again; only a lost connection is worth another try.
        retry: (failures, error) => failures < 2 && !((error as { status?: number }).status ?? 0),
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    // Query decides what is fresh, so a preload must not hold data of its own.
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: ({ error, reset }) => (
      <TroublePage
        title="This page tore"
        home={<Link to="/" />}
        onRetry={reset}
        detail={error instanceof Error ? (error.stack ?? error.message) : String(error)}
      >
        Only the page. Your meetings are safe, and a recording that is running goes on.
      </TroublePage>
    ),
    defaultNotFoundComponent: () => (
      <TroublePage title="There is no such page" home={<Link to="/" />}>
        It may have moved. Everything you recorded is in the sketchbook.
      </TroublePage>
    ),
  });

  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
