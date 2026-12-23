import type { ComponentProps } from "react";
import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import { cn } from "@app/ui/lib/utils";

const VARIANTS = {
  default:
    "flex field-sizing-content min-h-16 w-full resize-none rounded-2xl border border-transparent bg-input/50 px-2.5 py-2 text-base transition-[color,box-shadow] duration-200 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
  paper:
    "w-full min-w-0 rounded-xl border bg-background/60 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring",
  /** No box of its own, for a field that is part of something else. */
  bare: "min-w-0 bg-transparent outline-none placeholder:text-muted-foreground",
};

function Textarea({
  className,
  variant = "default",
  ...props
}: ComponentProps<typeof TextareaPrimitive> & { variant?: keyof typeof VARIANTS }) {
  return (
    <TextareaPrimitive
      data-slot="textarea"
      className={cn(VARIANTS[variant], className)}
      {...props}
    />
  );
}

export { Textarea };
