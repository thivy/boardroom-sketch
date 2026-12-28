"use client";

import type { ComponentProps, ReactNode } from "react";
import { ScrollArea } from "@app/ui/components/scroll-area";
import {
  Popover,
  PopoverClose,
  PopoverContent as Content,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { cn } from "@app/ui/lib/utils";

function PopoverContent({
  className,
  contentClassName,
  sideOffset = 8,
  children,
  ...props
}: Omit<ComponentProps<typeof Content>, "children"> & {
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <Content
      sideOffset={sideOffset}
      className={cn(
        "floating-surface pointer-events-auto z-50 max-h-(--available-height) w-80 max-w-[calc(100vw-2rem)] overflow-hidden p-0",
        className,
      )}
      {...props}
    >
      <ScrollArea
        className="max-h-[inherit]"
        contentClassName={cn("grid grid-cols-1 gap-3 p-4", contentClassName)}
      >
        {children}
      </ScrollArea>
    </Content>
  );
}

export { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger };
