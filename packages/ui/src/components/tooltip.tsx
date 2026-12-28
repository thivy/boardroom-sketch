"use client";

import type { ComponentProps, ReactElement, ReactNode } from "react";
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

export function IconTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactElement<Record<string, unknown>>;
}) {
  return (
    <Tooltip type="label" delay={120} closeDelay={0}>
      <TooltipTrigger aria-label={label} render={children} />
      <TooltipContent side="bottom" sideOffset={6} className="px-2.5 py-1.5 font-medium">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent };
