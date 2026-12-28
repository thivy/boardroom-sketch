"use client";

import type { ComponentProps, ReactNode } from "react";
import {
  Collapsible,
  CollapsiblePanel as Panel,
  CollapsibleTrigger as Trigger,
} from "@ui-sdk/react/collapsible";
import { ChevronRightIcon } from "@app/ui/components/icons";
import { cn } from "@app/ui/lib/utils";

function CollapsibleTrigger({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Trigger>, "children"> & { children?: ReactNode }) {
  return (
    <Trigger
      className={cn(
        "group/trigger flex w-fit cursor-pointer items-center gap-2 rounded-control py-1.5 font-medium outline-none transition-colors hover:text-highlight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      {...props}
    >
      <ChevronRightIcon
        aria-hidden="true"
        className="size-3.5 text-muted-foreground transition-transform duration-180 ease-settle group-data-open/trigger:rotate-90"
      />
      {children}
    </Trigger>
  );
}

function CollapsiblePanel({ className, ...props }: ComponentProps<typeof Panel>) {
  return (
    <Panel
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-180 ease-settle data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:h-0 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

export { Collapsible, CollapsiblePanel, CollapsibleTrigger };
