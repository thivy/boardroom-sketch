"use client";

import type { ComponentProps, ReactNode } from "react";
import {
  Menu as DropdownMenu,
  MenuTrigger as DropdownMenuTrigger,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuRadioGroup as DropdownMenuRadioGroup,
  MenuRadioItem,
  MenuItemIndicator,
} from "@ui-sdk/react/menu";
import { cn } from "@app/ui/lib/utils";
import { CheckIcon } from "@app/ui/components/icons";
import { ScrollArea } from "@app/ui/components/scroll-area";

function DropdownMenuContent({
  className,
  align = "start",
  sideOffset = 4,
  children,
  ...props
}: Omit<ComponentProps<typeof MenuContent>, "children"> & { children: ReactNode }) {
  return (
    <MenuContent
      align={align}
      sideOffset={sideOffset}
      className={cn(
        "floating-surface pointer-events-auto z-50 max-h-(--available-height) min-w-40 overflow-hidden p-0",
        className,
      )}
      {...props}
    >
      <ScrollArea className="max-h-[inherit]" contentClassName="p-1.5" tabIndex={-1}>
        {children}
      </ScrollArea>
    </MenuContent>
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof MenuRadioItem>, "children"> & { children?: ReactNode }) {
  return (
    <MenuRadioItem className={cn("menu-row", className)} {...props}>
      {children}
      <MenuItemIndicator className="ms-auto">
        <CheckIcon className="size-4" />
      </MenuItemIndicator>
    </MenuRadioItem>
  );
}

function DropdownMenuItem({ className, ...props }: ComponentProps<typeof MenuItem>) {
  return <MenuItem className={cn("menu-row", className)} {...props} />;
}

function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof MenuSeparator>) {
  return <MenuSeparator className={cn("my-1 bg-transparent", className)} {...props} />;
}

export {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
};
