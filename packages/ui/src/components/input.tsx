import type { ComponentProps } from "react";
import { Input as InputPrimitive } from "@ui-sdk/react/input";
import { cn } from "@app/ui/lib/utils";

const VARIANTS = {
  default:
    "field-surface h-9 w-full rounded-control px-3.5 py-1 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium",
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
