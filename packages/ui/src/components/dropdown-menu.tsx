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

function DropdownMenuContent({
  className,
  align = "start",
  sideOffset = 4,
  ...props
}: ComponentProps<typeof MenuContent>) {
  return (
    <MenuContent
      align={align}
      sideOffset={sideOffset}
      className={cn(
        "pointer-events-auto z-50 max-h-(--available-height) min-w-32 overflow-auto",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof MenuRadioItem>, "children"> & { children?: ReactNode }) {
  return (
    <MenuRadioItem className={className} {...props}>
      {children}
      <MenuItemIndicator className="ms-auto">
        <CheckIcon className="size-4" />
      </MenuItemIndicator>
    </MenuRadioItem>
  );
}

function DropdownMenuItem({ className, ...props }: ComponentProps<typeof MenuItem>) {
  return <MenuItem className={className} {...props} />;
}

function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof MenuSeparator>) {
  return <MenuSeparator className={cn("my-1", className)} {...props} />;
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
