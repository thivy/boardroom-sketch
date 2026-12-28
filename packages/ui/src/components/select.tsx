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

function SelectTrigger({ className, ...props }: Omit<ComponentProps<typeof Trigger>, "children">) {
  return (
    <Trigger className={cn("w-full min-w-0", className)} {...props}>
      <SelectValue className="min-w-0 flex-1 truncate" />
      <ChevronDownIcon className="text-muted-foreground" />
    </Trigger>
  );
}

function SelectContent({ className, sideOffset = 4, ...props }: ComponentProps<typeof Content>) {
  return (
    <Content
      sideOffset={sideOffset}
      className={cn(
        "pointer-events-auto z-50 max-h-[min(20rem,var(--available-height))] max-w-80 min-w-(--anchor-width) overflow-auto",
        className,
      )}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Item>, "children"> & { children?: ReactNode }) {
  return (
    <Item className={className} {...props}>
      {children}
      <SelectItemIndicator className="ms-auto">
        <CheckIcon className="size-4" />
      </SelectItemIndicator>
    </Item>
  );
}

export { Select, SelectContent, SelectItem, SelectTrigger };
