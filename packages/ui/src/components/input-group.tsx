"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@app/ui/lib/utils";
import { InputGroup as InputGroupPrimitive } from "@ui-sdk/react/input";

import { Button } from "@app/ui/components/button";
import { Input } from "@app/ui/components/input";
import { Textarea } from "@app/ui/components/textarea";

function InputGroup({ className, ...props }: React.ComponentProps<typeof InputGroupPrimitive>) {
  return (
    <InputGroupPrimitive
      data-slot="input-group"
      className={cn(
        "group/input-group field-surface relative flex w-full items-center has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:flex-col has-[>input]:h-9",
        className,
      )}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex shrink-0 items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start": "order-first ps-3 has-[>button]:ps-1",
        "inline-end": "order-last pe-3 has-[>button]:pe-1",
        "block-start": "order-first w-full justify-start px-3 pt-2.5 [.border-b]:pb-2.5",
        "block-end": "order-last w-full justify-start px-3 pb-2.5 [.border-t]:pt-2.5",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      {...props}
    />
  );
}

const inputGroupButtonVariants = cva("flex items-center gap-2 rounded-2xl text-sm shadow-none", {
  variants: {
    size: {
      xs: "h-7 gap-1 rounded-xl px-2 [&>svg:not([class*='size-'])]:size-3.5",
      sm: "",
      "icon-xs": "size-7 rounded-xl p-0 has-[>svg]:p-0",
      "icon-sm": "size-9 p-0 has-[>svg]:p-0",
    },
  },
  defaultVariants: {
    size: "xs",
  },
});

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "type"> &
  VariantProps<typeof inputGroupButtonVariants> & {
    type?: "button" | "submit" | "reset";
  }) {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input
      className={cn(
        "h-full flex-1 rounded-none border-0 bg-transparent hover:bg-transparent focus-within:outline-none focus-visible:outline-none",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({ className, ...props }: React.ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      className={cn(
        "flex-1 resize-none rounded-none border-0 bg-transparent py-2.5 hover:bg-transparent focus-within:outline-none focus-visible:outline-none",
        className,
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
};
