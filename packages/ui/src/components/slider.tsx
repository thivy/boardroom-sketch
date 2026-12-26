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
      <SliderControl>
        <SliderTrack>
          <SliderIndicator />
          <SliderThumb aria-label={label} />
        </SliderTrack>
      </SliderControl>
    </Root>
  );
}

export { Slider };
