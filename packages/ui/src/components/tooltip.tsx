"use client";

import type { ComponentProps, ReactNode } from "react";
import { Tooltip, TooltipTrigger, TooltipContent as Content } from "@ui-sdk/react/tooltip";
import { cn } from "@app/ui/lib/utils";

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  children,
  ...props
}: Omit<ComponentProps<typeof Content>, "children"> & { children?: ReactNode }) {
  return (
    <Content
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "relative z-50 w-max max-w-64 origin-(--transform-origin) rounded-control bg-secondary px-2.5 py-1.5 text-xs text-foreground transition-[opacity,scale] ease-snap data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    >
      {children}
    </Content>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent };
