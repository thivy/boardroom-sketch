"use client";

import type { ComponentProps } from "react";
import { Progress as Root, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { cn } from "@app/ui/lib/utils";

function Progress({ className, ...props }: Omit<ComponentProps<typeof Root>, "children">) {
  return (
    <Root className={cn("w-full", className)} {...props}>
      <ProgressTrack className="h-1 overflow-hidden rounded-full bg-secondary">
        <ProgressIndicator className="h-full min-w-[3%] rounded-full bg-ink transition-[width] duration-700" />
      </ProgressTrack>
    </Root>
  );
}

export { Progress };
