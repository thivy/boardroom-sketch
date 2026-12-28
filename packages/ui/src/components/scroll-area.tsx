"use client";

import {
  ScrollArea as Root,
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import type { ComponentProps } from "react";
import { cn } from "@app/ui/lib/utils";

// Size the root with className. Refs, scroll events and accessible names belong to the viewport.
export function ScrollArea({
  className,
  contentClassName,
  viewportClassName,
  orientation = "vertical",
  children,
  ...viewport
}: ComponentProps<"div"> & {
  contentClassName?: string;
  viewportClassName?: string;
  orientation?: "vertical" | "horizontal" | "both";
}) {
  return (
    <Root
      type="auto"
      className={cn("min-h-0 min-w-0 rounded-none border-0 text-inherit", className)}
    >
      <ScrollAreaViewport
        role={viewport["aria-label"] ? "group" : undefined}
        className={cn("max-h-[inherit]", viewportClassName)}
        {...viewport}
      >
        <ScrollAreaContent className={cn("min-w-0 p-0", contentClassName)}>
          {children}
        </ScrollAreaContent>
      </ScrollAreaViewport>
      {orientation !== "horizontal" && (
        <ScrollAreaScrollbar orientation="vertical" className="z-20">
          <ScrollAreaThumb />
        </ScrollAreaScrollbar>
      )}
      {orientation !== "vertical" && (
        <ScrollAreaScrollbar orientation="horizontal" className="z-20">
          <ScrollAreaThumb />
        </ScrollAreaScrollbar>
      )}
      {orientation === "both" && <ScrollAreaCorner />}
    </Root>
  );
}
