"use client";

import type { ComponentProps } from "react";
import {
  Slider as Root,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { cn } from "@app/ui/lib/utils";

/** One thumb on a thin line. The label names the thumb, which is what takes focus. */
function Slider({
  className,
  "aria-label": label,
  ...props
}: Omit<ComponentProps<typeof Root>, "children" | "aria-label"> & { "aria-label": string }) {
  return (
    <Root className={cn("min-w-0", className)} {...props}>
      <SliderControl className="flex h-6 cursor-pointer touch-none items-center px-1.75 select-none">
        <SliderTrack className="relative h-1 w-full rounded-full bg-input shadow-well">
          <SliderIndicator className="h-full rounded-full bg-primary" />
          <SliderThumb
            aria-label={label}
            className="top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-control ring-2 ring-primary transition-[scale] ease-spring hover:scale-120 has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring data-dragging:scale-120"
          />
        </SliderTrack>
      </SliderControl>
    </Root>
  );
}

export { Slider };
