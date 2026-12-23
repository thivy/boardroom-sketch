import { SidebarInset, SidebarProvider } from "@app/ui/components/sidebar";
import type { LucideIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { createStore } from "../shared/client/create-store";
import { AppSidebar } from "./app-sidebar";

export type NavItem = {
  label: string;
  icon: LucideIcon;
  /** The link the app builds with its router; the sidebar renders its button as this element. */
  link: ReactElement<Record<string, unknown>>;
};

export type AppShellProps = {
  /** Whether the sidebar starts open; the app reads it from the cookie the sidebar writes. */
  defaultOpen?: boolean;
  navItems?: NavItem[];
  /** Recordings that are running, so the mark is in sight on every page. */
  live?: ReactNode;
  /** Whose Copilot is in use. */
  account?: ReactNode;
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
  navItems = [],
  live,
  account,
  wide = false,
  children,
}: AppShellProps) {
  const chosen = sidebar.useStore((state) => state.open);
  const openOnWide = sidebar.useStore((state) => state.openOnWide);
  return (
    <SidebarProvider
      open={wide ? openOnWide : (chosen ?? defaultOpen)}
      onOpenChange={(open) => sidebar.set(wide ? { openOnWide: open } : { open })}
      className="paper h-dvh min-h-0"
    >
      <AppSidebar navItems={navItems} live={live} account={account} />
      <SidebarInset className="min-w-0 overflow-hidden bg-transparent">{children}</SidebarInset>
    </SidebarProvider>
  );
}
