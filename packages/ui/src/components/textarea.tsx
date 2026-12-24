import type { ComponentProps } from "react";
import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import { cn } from "@app/ui/lib/utils";

const VARIANTS = {
  default: "field-surface block w-full rounded-control px-3.5 py-2.5",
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
