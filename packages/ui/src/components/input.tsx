import type { ComponentProps } from "react";
import { Input as InputPrimitive } from "@ui-sdk/react/input";
import { cn } from "@app/ui/lib/utils";

const VARIANTS = {
  default:
    "h-8 w-full min-w-0 rounded-2xl border border-transparent bg-input/50 px-2.5 py-1 text-base transition-[color,box-shadow] duration-200 outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
  paper:
    "h-9 w-full min-w-0 rounded-xl border bg-background/60 px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring",
  /** No box of its own, for a field that is part of something else. */
  bare: "min-w-0 bg-transparent outline-none placeholder:text-muted-foreground",
};

function Input({
  className,
  variant = "default",
  ...props
}: ComponentProps<typeof InputPrimitive> & { variant?: keyof typeof VARIANTS }) {
  return (
    <InputPrimitive data-slot="input" className={cn(VARIANTS[variant], className)} {...props} />
  );
}

export { Input };
