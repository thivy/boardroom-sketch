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
        "floating-surface z-50 w-max max-w-64 rounded-control px-3 py-2 text-xs leading-relaxed",
        className,
      )}
      {...props}
    >
      {children}
    </Content>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent };
