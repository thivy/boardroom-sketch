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
        "peer group/switch relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full bg-graphite/60 p-0.5 shadow-well transition-colors duration-200 outline-none after:absolute after:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:outline-destructive data-[size=sm]:h-4.5 data-[size=sm]:w-8 data-checked:bg-primary data-checked:shadow-action data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchThumb
        data-slot="switch-thumb"
        className="pointer-events-none block aspect-square h-full rounded-full bg-white shadow-[0_1px_4px_#0005] transition-transform duration-200 ease-spring motion-safe:group-active/switch:scale-90 data-checked:translate-x-full rtl:data-checked:-translate-x-full"
      />
    </SwitchPrimitive>
  );
}

export { Switch };
