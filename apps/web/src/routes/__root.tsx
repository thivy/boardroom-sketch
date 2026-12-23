import { themeScript } from "@app/features/app-header";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import appCss from "../styles.css?url";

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
  component: () => (
    <RootDocument>
      <Outlet />
    </RootDocument>
  ),
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className="h-full" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="h-full bg-background font-sans text-[15px] leading-[1.6] text-foreground antialiased max-sm:text-base">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
