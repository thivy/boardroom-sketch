import type { ComponentProps } from "react";
import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import { cn } from "@app/ui/lib/utils";

const VARIANTS = {
  default: "field-surface px-3.5 py-3 leading-relaxed placeholder:text-muted-foreground",
  bare: "h-auto min-h-0 min-w-0 border-0 bg-transparent p-0 outline-none focus-visible:outline-none",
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
