import { themeScript } from "@app/features/app-header";
import { ErrorBoundary, UnexpectedErrorNotice } from "@app/features/shared/client";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import appCss from "@app/web/styles.css?url";

// Prototypes are written by a model, so the only frames the app may show are its own locked ones.
const CONTENT_POLICY =
  "frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  headers: () => ({ "Content-Security-Policy": CONTENT_POLICY }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Boardroom Sketch" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico" },
    ],
    scripts: [{ children: themeScript }],
  }),
  shellComponent: RootDocument,
  component: Outlet,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className="h-full" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="h-full bg-background font-sans text-sm leading-normal text-foreground antialiased">
        <ErrorBoundary label="Application" home>
          {children}
        </ErrorBoundary>
        <UnexpectedErrorNotice />
        <Scripts />
      </body>
    </html>
  );
}
