"use client";

import type { ComponentProps } from "react";
import {
  SegmentedControl as Control,
  SegmentedControlIndicator,
  SegmentedControlItem as Item,
} from "@ui-sdk/react/segmented-control";
import { cn } from "@app/ui/lib/utils";

function SegmentedControl({ className, children, ...props }: ComponentProps<typeof Control>) {
  return (
    <Control
      className={cn(
        "relative inline-flex h-8 items-center rounded-control bg-secondary p-0.5",
        className,
      )}
      {...props}
    >
      <SegmentedControlIndicator className="absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-md bg-card transition-[left,width] duration-250 ease-snap" />
      {children as React.ReactNode}
    </Control>
  );
}

function SegmentedControlItem({ className, ...props }: ComponentProps<typeof Item>) {
  return (
    <Item
      className={cn(
        "relative z-10 inline-flex h-full cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-muted-foreground transition-[color,scale] outline-none select-none hover:text-foreground focus-visible:outline-2 motion-safe:active:scale-95 data-checked:text-foreground [&_svg]:size-3.5",
        className,
      )}
      {...props}
    />
  );
}

export { SegmentedControl, SegmentedControlItem };
