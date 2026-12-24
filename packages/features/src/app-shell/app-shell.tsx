import { SidebarInset, SidebarProvider, SidebarTrigger } from "@app/ui/components/sidebar";
import { Mark } from "@app/ui/components/mark";
import type { LucideIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { createStore } from "../shared/client/create-store";
import { AppSidebar } from "./app-sidebar";
import { WindowControls } from "../app-header/window-controls";
import { useSafeView } from "../shared/client/safe-view";

export type NavItem = {
  label: string;
  detail?: string;
  icon: LucideIcon;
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
  shortcuts: NavItem[];
  recent: NavItem[];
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
  shortcuts,
  recent,
  wide = false,
  children,
}: AppShellProps) {
  const chosen = sidebar.useStore((state) => state.open);
  const openOnWide = sidebar.useStore((state) => state.openOnWide);
  const safe = useSafeView();
  return (
    <SidebarProvider
      open={wide ? openOnWide : (chosen ?? defaultOpen)}
      onOpenChange={(open) => sidebar.set(wide ? { openOnWide: open } : { open })}
      className="h-dvh min-h-0 flex-col bg-sidebar"
    >
      <header className="relative flex h-12 shrink-0 items-center gap-2 px-3 [-webkit-app-region:drag]">
        {safe ? (
          <Mark />
        ) : (
          cloneElement(
            home,
            {
              "aria-label": "Back to Sketchbook",
              className:
                "rounded-lg transition-transform [-webkit-app-region:no-drag] motion-safe:hover:scale-105 motion-safe:active:scale-95",
            },
            <Mark />,
          )
        )}
        <SidebarTrigger
          className="text-muted-foreground [-webkit-app-region:no-drag]"
          data-private=""
        />
        <div className="mx-auto w-[min(48%,27rem)] [-webkit-app-region:no-drag] sm:absolute sm:left-1/2 sm:-translate-x-1/2">
          {!safe && search}
        </div>
        <div className="ms-auto flex items-center gap-2 [-webkit-app-region:no-drag]">
          {!safe && account}
          <WindowControls />
        </div>
      </header>
      <div className="flex min-h-0 flex-1 pe-2 pb-2 max-md:ps-2">
        <AppSidebar navItems={navItems} live={live} recent={recent} shortcuts={shortcuts} />
        <SidebarInset className="canvas md:peer-data-[state=collapsed]:ms-2 in-data-safe:ms-2">
          {children}
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
