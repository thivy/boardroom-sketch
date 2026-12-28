"use client";

import type { ComponentProps, ReactNode } from "react";
import { ScrollArea } from "@app/ui/components/scroll-area";
import {
  createDialogController,
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent as Content,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { cn } from "@app/ui/lib/utils";

/** `bare` leaves out the card, for content that fills the screen. */
function DialogContent({
  className,
  bare = false,
  scrollable = !bare,
  contentClassName,
  children,
  ...props
}: Omit<ComponentProps<typeof Content>, "children"> & {
  bare?: boolean;
  scrollable?: boolean;
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <>
      <DialogBackdrop className="backdrop-blur-[2px]" />
      <Content
        data-slot={bare ? "fullscreen-dialog" : "dialog-content"}
        className={cn(
          "fixed z-50 overflow-hidden p-0",
          bare
            ? "m-0 h-auto max-h-none w-auto gap-0 rounded-none border-0"
            : "floating-surface inset-auto top-1/2 left-1/2 m-0 grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl",
          className,
        )}
        {...props}
      >
        {scrollable ? (
          <ScrollArea
            className="max-h-[inherit]"
            contentClassName={cn("grid grid-cols-1 gap-5 p-5 sm:p-6", contentClassName)}
          >
            {children}
          </ScrollArea>
        ) : (
          children
        )}
      </Content>
    </>
  );
}

export {
  createDialogController,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
};
