import { SidebarTrigger } from "@app/ui/components/sidebar";
import type { ReactNode } from "react";
import { WindowControls } from "./window-controls";

export type AppHeaderProps = {
  title?: ReactNode;
  /** Shown at the end of the header, before the window's own buttons. */
  children?: ReactNode;
};

// In the desktop app the window has no native title bar, so empty space in the header drags it.
export function AppHeader({ title, children }: AppHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 [-webkit-app-region:drag]">
      <SidebarTrigger className="size-8 shrink-0 text-muted-foreground hover:text-foreground [-webkit-app-region:no-drag]" />
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {typeof title === "string" ? (
          <h1 className="truncate text-[14px] font-medium">{title}</h1>
        ) : (
          title
        )}
      </div>
      {children && (
        <div className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
          {children}
        </div>
      )}
      <WindowControls />
    </header>
  );
}
