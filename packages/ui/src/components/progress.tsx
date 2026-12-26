"use client";

import type { ComponentProps } from "react";
import { Progress as Root, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { cn } from "@app/ui/lib/utils";

function Progress({ className, ...props }: Omit<ComponentProps<typeof Root>, "children">) {
  return (
    <Root className={cn("min-w-0", className)} {...props}>
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </Root>
  );
}

export { Progress };
