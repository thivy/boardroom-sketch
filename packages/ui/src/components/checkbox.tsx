"use client";

import type { ComponentProps } from "react";
import { Checkbox as Control, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { CheckIcon } from "lucide-react";
import { cn } from "@app/ui/lib/utils";

function Checkbox({ className, ...props }: Omit<ComponentProps<typeof Control>, "children">) {
  return (
    <Control
      className={cn(
        "relative grid size-4 shrink-0 cursor-pointer place-items-center rounded-[5px] border border-graphite bg-well text-primary-foreground shadow-well transition-[color,scale,background-color,border-color] outline-none after:absolute after:-inset-1.5 hover:border-highlight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-90 data-checked:border-transparent data-checked:bg-primary data-checked:shadow-action data-disabled:cursor-default data-disabled:opacity-60",
        className,
      )}
      {...props}
    >
      <CheckboxIndicator className="grid animate-check place-items-center">
        <CheckIcon aria-hidden="true" className="size-3" strokeWidth={3.5} />
      </CheckboxIndicator>
    </Control>
  );
}

export { Checkbox };
