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
      className={cn("items-center gap-0.5 rounded-xl border-0 bg-well p-0.5", className)}
      {...props}
    >
      <SegmentedControlIndicator className="rounded-control border-0 bg-selected shadow-panel motion-safe:transition-[left,top,width,height] motion-safe:duration-180 motion-safe:ease-settle" />
      {children as React.ReactNode}
    </Control>
  );
}

function SegmentedControlItem({ className, ...props }: ComponentProps<typeof Item>) {
  return (
    <Item
      className={cn(
        "gap-2 rounded-control text-[13px] font-medium transition-colors hover:text-foreground data-checked:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { SegmentedControl, SegmentedControlItem };
