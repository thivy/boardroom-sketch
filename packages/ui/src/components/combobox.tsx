"use client";

import type { ComponentProps, ReactNode } from "react";
import {
  Combobox,
  ComboboxClear,
  ComboboxContent as Content,
  ComboboxEmpty as Empty,
  ComboboxInput as Input,
  ComboboxItem as Item,
  ComboboxItemIndicator,
  ComboboxList as List,
  ComboboxTrigger,
  type ListItem,
} from "@ui-sdk/react/combobox";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "@app/ui/components/icons";
import { cn } from "@app/ui/lib/utils";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { buttonVariants } from "@app/ui/components/button";
import { InputGroup, InputGroupAddon } from "@app/ui/components/input-group";

const iconButton = buttonVariants({ variant: "ghost", size: "icon-xs" });

function ComboboxInput({
  className,
  showClear = false,
  ...props
}: Omit<ComponentProps<typeof Input>, "className"> & { className?: string; showClear?: boolean }) {
  return (
    <InputGroup
      className={className}
      aria-label={props["aria-label"]}
      aria-labelledby={props["aria-labelledby"]}
    >
      <Input
        className="h-full min-w-0 flex-1 border-0 bg-transparent focus-visible:outline-none"
        {...props}
      />
      <InputGroupAddon align="inline-end">
        {showClear && (
          <ComboboxClear aria-label="Clear selection" className={iconButton}>
            <XIcon />
          </ComboboxClear>
        )}
        <ComboboxTrigger aria-label="Show options" className={iconButton}>
          <ChevronsUpDownIcon />
        </ComboboxTrigger>
      </InputGroupAddon>
    </InputGroup>
  );
}

function ComboboxContent({
  className,
  sideOffset = 6,
  children,
  ...props
}: Omit<ComponentProps<typeof Content>, "children"> & { children: ReactNode }) {
  return (
    <Content
      sideOffset={sideOffset}
      className={cn(
        "floating-surface z-50 max-h-[min(18rem,var(--available-height))] w-(--anchor-width) min-w-36 overflow-hidden p-0",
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

function ComboboxList<T extends string | number>({
  items,
  ...props
}: Omit<ComponentProps<typeof List>, "children"> & { items: readonly ListItem<T>[] }) {
  return (
    <List {...props}>
      {(state) => {
        const visible = new Set(
          state.items.flatMap((item) =>
            typeof item === "object" && "value" in item ? [item.value] : [],
          ),
        );
        return items
          .filter((item) => visible.has(item.value))
          .map((item) => (
            <ComboboxItem
              key={item.value}
              value={item.value}
              label={item.label}
              disabled={item.disabled}
            >
              {item.label}
            </ComboboxItem>
          ));
      }}
    </List>
  );
}

function ComboboxEmpty({ className, ...props }: ComponentProps<typeof Empty>) {
  return (
    <Empty
      className={cn("px-3 py-2 text-center text-sm text-muted-foreground empty:hidden", className)}
      {...props}
    />
  );
}

function ComboboxItem<T extends string | number>({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Item<T>>, "children"> & { children?: ReactNode }) {
  return (
    <Item className={cn("menu-row", className)} {...props}>
      <span className="truncate">{children}</span>
      <ComboboxItemIndicator className="ms-auto">
        <CheckIcon className="size-4" />
      </ComboboxItemIndicator>
    </Item>
  );
}

export { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList };
