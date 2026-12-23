"use client";

import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  toast,
} from "@ui-sdk/react/toast";
import { XIcon } from "lucide-react";

/** Where short messages appear, such as "Deleted" with a way to undo it. One for the whole app. */
function Toaster() {
  return (
    <ToastRegion
      data-agent-hidden
      className="fixed right-4 bottom-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 outline-none"
    >
      {() => (
        <Toast className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 rounded-2xl border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-float transition-[opacity,translate] duration-200 ease-snap data-ending-style:opacity-0 data-starting-style:translate-y-3 data-starting-style:opacity-0">
          <div className="min-w-0">
            <ToastTitle className="font-medium" />
            <ToastDescription className="text-muted-foreground" />
          </div>
          <ToastAction className="rounded-full border px-3 py-1 text-[13px] font-medium hover:bg-muted" />
          <ToastClose aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
            <XIcon className="size-4" />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}

export { Toaster, toast };
