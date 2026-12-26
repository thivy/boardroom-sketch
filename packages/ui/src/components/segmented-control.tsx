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
    <Control className={cn("items-center border-0 outline-1 outline-border", className)} {...props}>
      <SegmentedControlIndicator />
      {children as React.ReactNode}
    </Control>
  );
}

function SegmentedControlItem({ className, ...props }: ComponentProps<typeof Item>) {
  return <Item className={cn("gap-1.5", className)} {...props} />;
}

export { SegmentedControl, SegmentedControlItem };
