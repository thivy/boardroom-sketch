import { SidebarInset, SidebarProvider, SidebarTrigger } from "@app/ui/components/sidebar";
import { Mark } from "@app/ui/components/mark";
import type { AppIcon } from "@app/ui/components/icons";
import { cn } from "@app/ui/lib/utils";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { createStore } from "@app/features/shared/client/create-store";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { AppSidebar } from "@app/features/app-shell/app-sidebar";
import { WindowControls } from "@app/features/app-header/window-controls";

export type NavItem = {
  label: string;
  active?: boolean;
  detail?: string;
  icon: AppIcon;
  /** The link the app builds with its router; the sidebar renders its button as this element. */
  link: ReactElement<Record<string, unknown>>;
};

export type AppShellProps = {
  /** Whether the sidebar starts open; the app reads it from the cookie the sidebar writes. */
  defaultOpen?: boolean;
  navItems: NavItem[];
  home: ReactElement<Record<string, unknown>>;
  /** Recordings that are running, so the mark is in sight on every page. */
  live?: ReactNode;
  /** Whose Copilot is in use. */
  account?: ReactNode;
  search: ReactNode;
  recent: ReactNode;
  /** The page needs all the width there is, so the sidebar waits until somebody opens it. */
  wide?: boolean;
  children: ReactNode;
};

const sidebar = createStore(
  { open: undefined as boolean | undefined, openOnWide: false },
  { onUnused: () => {} },
);

export function AppShell({
  defaultOpen = true,
  navItems,
  home,
  live,
  account,
  search,
  recent,
  wide = false,
  children,
}: AppShellProps) {
  const chosen = sidebar.useStore((state) => state.open);
  const openOnWide = sidebar.useStore((state) => state.openOnWide);
  const open = wide ? openOnWide : (chosen ?? defaultOpen);
  return (
    <SidebarProvider
      open={open}
      onOpenChange={(open) => sidebar.set(wide ? { openOnWide: open } : { open })}
      className="h-dvh min-h-0 bg-sidebar py-1.5 pe-1.5 [--ui-radius:0.5rem] max-md:ps-1.5"
    >
      <ErrorBoundary label="Sidebar">
        <AppSidebar home={home} navItems={navItems} live={live} recent={recent} account={account} />
      </ErrorBoundary>
      <SidebarInset className="min-w-0 overflow-hidden rounded-[10px] border bg-background [--bg:light-dark(#fafafa,#1c1c1f)] [--surface:var(--bg)] md:peer-data-[state=collapsed]:ms-1.5">
        <header className="flex h-11 shrink-0 items-center gap-1.5 border-b px-2 [-webkit-app-region:drag]">
          {cloneElement(
            home,
            {
              "aria-label": "Back to Workspace",
              className: cn(
                "shrink-0 rounded-md [-webkit-app-region:no-drag]",
                open && "md:hidden",
              ),
            },
            <Mark />,
          )}
          <SidebarTrigger className="text-muted-foreground [-webkit-app-region:no-drag]" />
          <div className="min-w-0 max-w-md flex-1 [-webkit-app-region:no-drag]">
            <ErrorBoundary label="Search">{search}</ErrorBoundary>
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
            <ErrorBoundary label="Window controls">
              <WindowControls />
            </ErrorBoundary>
          </div>
        </header>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
