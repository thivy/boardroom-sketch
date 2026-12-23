"use client";

import type { ComponentProps } from "react";
import { Progress as Root, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { cn } from "@app/ui/lib/utils";

function Progress({ className, ...props }: Omit<ComponentProps<typeof Root>, "children">) {
  return (
    <Root className={cn("w-full", className)} {...props}>
      <ProgressTrack className="h-1 overflow-hidden rounded-full bg-well shadow-well">
        <ProgressIndicator className="h-full rounded-full bg-highlight transition-[width] duration-300 ease-snap data-indeterminate:animate-pulse-soft" />
      </ProgressTrack>
    </Root>
  );
}

export { Progress };
