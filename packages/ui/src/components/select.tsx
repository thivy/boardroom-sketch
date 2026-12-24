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
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "@app/ui/lib/utils";

function SelectTrigger({ className, ...props }: Omit<ComponentProps<typeof Trigger>, "children">) {
  return (
    <Trigger
      className={cn(
        "field-surface flex h-9 w-full cursor-pointer items-center gap-2 rounded-control px-3.5 text-left data-disabled:opacity-50 data-open:border-ring",
        className,
      )}
      {...props}
    >
      <SelectValue className="min-w-0 flex-1 truncate data-placeholder:text-muted-foreground" />
      <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </Trigger>
  );
}

function SelectContent({ className, sideOffset = 4, ...props }: ComponentProps<typeof Content>) {
  return (
    <Content
      sideOffset={sideOffset}
      className={cn(
        "pointer-events-auto z-50 max-h-[min(20rem,var(--available-height))] max-w-80 min-w-(--anchor-width) origin-(--transform-origin) overflow-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-float outline-none transition-[opacity,scale] ease-snap data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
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
    <Item
      className={cn(
        "relative flex cursor-default items-center rounded-xl py-1.5 pr-8 pl-2.5 text-[13px] outline-none select-none data-disabled:opacity-50 data-highlighted:bg-foreground/8 data-selected:font-medium",
        className,
      )}
      {...props}
    >
      {children}
      <SelectItemIndicator className="absolute right-2.5 text-ink">
        <CheckIcon aria-hidden="true" className="size-4" />
      </SelectItemIndicator>
    </Item>
  );
}

export { Select, SelectContent, SelectItem, SelectTrigger };
