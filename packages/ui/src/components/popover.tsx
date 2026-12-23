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
        "pointer-events-auto z-50 max-h-(--available-height) w-80 origin-(--transform-origin) overflow-auto rounded-panel border bg-popover p-5 text-sm text-popover-foreground shadow-float outline-none transition-[opacity,scale] duration-200 ease-snap data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

export { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger };
