"use client";

import type { ComponentProps } from "react";
import { Switch as SwitchPrimitive, SwitchThumb } from "@ui-sdk/react/switch";
import { cn } from "@app/ui/lib/utils";

function Switch({
  className,
  size = "default",
  ...props
}: ComponentProps<typeof SwitchPrimitive> & {
  size?: "sm" | "default";
}) {
  return (
    <SwitchPrimitive
      data-slot="switch"
      data-size={size}
      className={cn(
        "shrink-0 border-0 bg-foreground/20 p-[3px] transition-colors data-checked:bg-primary forced-colors:outline",
        size === "default" && "h-5 w-9",
        className,
      )}
      {...props}
    >
      <SwitchThumb
        className={cn(
          "bg-muted-foreground data-checked:bg-primary-foreground",
          size === "default" ? "size-3.5" : "size-3",
        )}
      />
    </SwitchPrimitive>
  );
}

export { Switch };
