"use client";

import type { ComponentProps } from "react";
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
  ...props
}: ComponentProps<typeof Content> & { bare?: boolean }) {
  return (
    <>
      <DialogBackdrop className="backdrop-blur-[2px]" />
      <Content
        data-slot={bare ? "fullscreen-dialog" : "dialog-content"}
        className={cn(
          "fixed z-50",
          bare
            ? "m-0 h-auto max-h-none w-auto gap-0 rounded-none border-0 p-0 [scrollbar-gutter:auto]"
            : "floating-surface inset-auto top-1/2 left-1/2 m-0 grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-5 rounded-2xl p-5 sm:p-6",
          className,
        )}
        {...props}
      />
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
