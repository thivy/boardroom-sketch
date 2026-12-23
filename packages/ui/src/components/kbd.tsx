import type { ComponentProps } from "react";
import { cn } from "@app/ui/lib/utils";

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-secondary px-1.5 font-sans text-[11px] font-medium text-foreground shadow-control ring-2 ring-well",
        className,
      )}
      {...props}
    />
  );
}
