"use client";

import type { ComponentProps } from "react";
import {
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
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <Content
        className={cn(
          "fixed z-50 text-popover-foreground outline-none transition-[opacity,scale,translate] duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
          !bare &&
            "top-1/2 left-1/2 grid max-h-[calc(100dvh-3rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-panel bg-card p-6 shadow-float ease-snap data-ending-style:scale-[0.98] data-starting-style:scale-[0.98]",
          className,
        )}
        {...props}
      />
    </>
  );
}

export { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger };
