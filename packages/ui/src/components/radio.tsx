"use client";

import type { ComponentProps, ReactNode } from "react";
import { Radio, RadioGroup as Group, RadioIndicator } from "@ui-sdk/react/radio";
import { CheckIcon } from "@app/ui/components/icons";
import { cn } from "@app/ui/lib/utils";

function RadioGroup({ className, ...props }: ComponentProps<typeof Group>) {
  return <Group className={cn("grid gap-0.5", className)} {...props} />;
}

function Swatch({ className, ...props }: Omit<ComponentProps<typeof Radio>, "children">) {
  return (
    <Radio
      className={cn(
        "grid size-5.5 place-items-center rounded-full transition-transform duration-200 ease-spring focus-visible:outline-2 focus-visible:outline-offset-4 motion-safe:hover:scale-110 motion-safe:active:scale-95 data-checked:ring-2 data-checked:ring-foreground/40 data-checked:ring-offset-2 data-checked:ring-offset-card",
        className,
      )}
      {...props}
    >
      <RadioIndicator className="flex size-auto bg-transparent">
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
        "flex h-auto w-full justify-start gap-3 rounded-control border-transparent px-2.5 py-2 text-left text-foreground hover:bg-muted data-checked:border-input",
        className,
      )}
      {...props}
    >
      {children}
      <RadioIndicator
        keepMounted
        className="ms-auto flex size-auto shrink-0 bg-transparent text-highlight data-unchecked:invisible"
      >
        <CheckIcon aria-hidden="true" className="size-4" />
      </RadioIndicator>
    </Radio>
  );
}

export { RadioGroup, RadioRow, Swatch };
