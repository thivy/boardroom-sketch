"use client";

import type { ComponentProps, ReactNode } from "react";
import {
  Select,
  SelectContent as Content,
  SelectItem as Item,
  SelectItemIndicator,
  SelectTrigger as Trigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { cn } from "@app/ui/lib/utils";
import { CheckIcon, ChevronDownIcon } from "@app/ui/components/icons";
import { ScrollArea } from "@app/ui/components/scroll-area";

function SelectTrigger({ className, ...props }: Omit<ComponentProps<typeof Trigger>, "children">) {
  return (
    <Trigger
      className={cn(
        "field-surface w-full gap-3 px-3.5 text-sm data-open:bg-control-hover",
        className,
      )}
      {...props}
    >
      <SelectValue className="min-w-0 flex-1 truncate" />
      <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
    </Trigger>
  );
}

function SelectContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: Omit<ComponentProps<typeof Content>, "children"> & { children: ReactNode }) {
  return (
    <Content
      sideOffset={sideOffset}
      className={cn(
        "floating-surface pointer-events-auto z-50 max-h-[min(20rem,var(--available-height))] max-w-80 min-w-(--anchor-width) overflow-hidden p-0",
        className,
      )}
      {...props}
    >
      <ScrollArea className="max-h-[inherit]" contentClassName="p-1.5" tabIndex={-1}>
        {children}
      </ScrollArea>
    </Content>
  );
}

function SelectItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Item>, "children"> & { children?: ReactNode }) {
  return (
    <Item className={cn("menu-row", className)} {...props}>
      {children}
      <SelectItemIndicator className="ms-auto">
        <CheckIcon className="size-4" />
      </SelectItemIndicator>
    </Item>
  );
}

export { Select, SelectContent, SelectItem, SelectTrigger };
