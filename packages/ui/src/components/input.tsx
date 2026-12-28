import type { ComponentProps } from "react";
import { Input as InputPrimitive } from "@ui-sdk/react/input";
import { cn } from "@app/ui/lib/utils";

const VARIANTS = {
  default: "field-surface px-3.5 placeholder:text-muted-foreground",
  bare: "h-auto min-h-0 min-w-0 border-0 bg-transparent p-0 outline-none focus-visible:outline-none",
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
