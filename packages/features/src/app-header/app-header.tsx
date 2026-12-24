import { cn } from "@app/ui/lib/utils";
import type { ReactNode } from "react";

export type AppHeaderProps = {
  title?: ReactNode;
  children?: ReactNode;
};

export function AppHeader({ title, children }: AppHeaderProps) {
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-2",
        typeof title === "string" ? "workspace pt-7 pb-5" : "border-b px-4 py-2.5",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-32 items-center gap-3">
        {typeof title === "string" ? (
          <h1 className="truncate text-[25px] leading-tight font-semibold tracking-[-0.035em]">
            {title}
          </h1>
        ) : (
          title
        )}
      </div>
      {children && (
        <div className="no-scrollbar flex max-w-full items-center gap-2 overflow-x-auto p-1 max-sm:gap-1">
          {children}
        </div>
      )}
    </header>
  );
}
