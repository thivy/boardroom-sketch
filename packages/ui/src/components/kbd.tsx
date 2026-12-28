import type { ComponentProps } from "react";
import { cn } from "@app/ui/lib/utils";

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center rounded-md border-0 bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground shadow-none",
        className,
      )}
      {...props}
    />
  );
}
