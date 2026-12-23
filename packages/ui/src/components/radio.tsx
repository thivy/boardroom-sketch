"use client";

import type { ComponentProps, ReactNode } from "react";
import { Radio, RadioGroup as Group, RadioIndicator } from "@ui-sdk/react/radio";
import { CheckIcon } from "lucide-react";
import { cn } from "@app/ui/lib/utils";

function RadioGroup({ className, ...props }: ComponentProps<typeof Group>) {
  return <Group className={cn("grid gap-0.5", className)} {...props} />;
}

function Swatch({ className, ...props }: Omit<ComponentProps<typeof Radio>, "children">) {
  return (
    <Radio
      className={cn(
        "grid size-5.5 place-items-center rounded-full shadow-control transition-transform duration-200 ease-spring focus-visible:outline-2 focus-visible:outline-offset-4 motion-safe:hover:scale-110 motion-safe:active:scale-95 data-checked:ring-2 data-checked:ring-foreground/40 data-checked:ring-offset-2 data-checked:ring-offset-card",
        className,
      )}
      {...props}
    >
      <RadioIndicator className="animate-check">
        <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={3} />
      </RadioIndicator>
    </Radio>
  );
}

function RadioRow({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Radio>, "children"> & { children?: ReactNode }) {
  return (
    <Radio
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none hover:bg-foreground/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-checked:bg-foreground/8 data-disabled:opacity-60",
        className,
      )}
      {...props}
    >
      {children}
      <RadioIndicator
        keepMounted
        className="text-highlight data-checked:animate-check data-unchecked:invisible"
      >
        <CheckIcon aria-hidden="true" className="size-4" />
      </RadioIndicator>
    </Radio>
  );
}

export { RadioGroup, RadioRow, Swatch };
