"use client";

import type { ComponentProps } from "react";
import {
  Popover,
  PopoverClose,
  PopoverContent as Content,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { cn } from "@app/ui/lib/utils";

function PopoverContent({ className, sideOffset = 8, ...props }: ComponentProps<typeof Content>) {
  return (
    <Content
      sideOffset={sideOffset}
      className={cn(
        "floating-surface pointer-events-auto z-50 max-h-(--available-height) w-80 max-w-[calc(100vw-2rem)] gap-3 overflow-auto p-4",
        className,
      )}
      {...props}
    />
  );
}

export { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger };
