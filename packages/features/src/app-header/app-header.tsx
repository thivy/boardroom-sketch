import { cn } from "@app/ui/lib/utils";
import type { ReactNode } from "react";

export type AppHeaderProps = {
  title?: ReactNode;
  center?: ReactNode;
  children?: ReactNode;
};

export function AppHeader({ title, center, children }: AppHeaderProps) {
  return (
    <header
      className={cn(
        "shrink-0 items-center gap-2",
        center
          ? "grid min-h-14 grid-cols-[minmax(0,1fr)_auto] @2xl/pane:grid-cols-[1fr_fit-content(33%)_1fr]"
          : "flex flex-wrap",
        typeof title === "string" ? "workspace pt-8 pb-5" : "bg-inherit px-4 py-2.5",
        center && "py-2",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-32 items-center gap-3">
        {typeof title === "string" ? (
          <h1 className="truncate font-serif text-[25px] leading-tight font-semibold tracking-tight">
            {title}
          </h1>
        ) : (
          title
        )}
      </div>
      {center && (
        <div className="col-span-full row-start-2 flex min-w-0 justify-center @2xl/pane:col-span-1 @2xl/pane:col-start-2 @2xl/pane:row-start-1">
          {center}
        </div>
      )}
      {children && (
        <div
          className={cn(
            "flex min-w-0 max-w-full flex-wrap items-center gap-2 p-1 max-sm:gap-1",
            center && "justify-end py-0",
          )}
        >
          {children}
        </div>
      )}
    </header>
  );
}
