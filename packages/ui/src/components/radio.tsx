"use client";

import type { ComponentProps, ReactNode } from "react";
import { Radio, RadioGroup as Group, RadioIndicator } from "@ui-sdk/react/radio";
import { CheckIcon } from "lucide-react";
import { cn } from "@app/ui/lib/utils";

function RadioGroup({ className, ...props }: ComponentProps<typeof Group>) {
  return <Group className={cn("grid gap-0.5", className)} {...props} />;
}

/** A radio that is a whole row, with a tick at its end while it is the chosen one. */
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
      <RadioIndicator keepMounted className="text-ink data-unchecked:invisible">
        <CheckIcon aria-hidden="true" className="size-4" />
      </RadioIndicator>
    </Radio>
  );
}

export { RadioGroup, RadioRow };
