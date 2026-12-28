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
import { XIcon } from "@app/ui/components/icons";

/** Where short messages appear, such as "Deleted" with a way to undo it. One for the whole app. */
function Toaster() {
  return (
    <ToastRegion
      data-agent-hidden
      className="fixed right-4 bottom-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 outline-none"
    >
      {() => (
        <Toast className="floating-surface grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 p-4">
          <div className="min-w-0">
            <ToastTitle className="font-medium" />
            <ToastDescription className="text-muted-foreground" />
          </div>
          <ToastAction />
          <ToastClose aria-label="Dismiss" className="size-8 rounded-full hover:bg-muted">
            <XIcon className="size-4" />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}

export { Toaster, toast };
