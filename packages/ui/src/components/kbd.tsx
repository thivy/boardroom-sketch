import type { ComponentProps } from "react";
import { cn } from "@app/ui/lib/utils";

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return <kbd className={cn("inline-flex items-center justify-center", className)} {...props} />;
}
