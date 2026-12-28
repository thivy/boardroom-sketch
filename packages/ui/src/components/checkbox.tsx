"use client";

import type { ComponentProps } from "react";
import { Checkbox as Control, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { CheckIcon, MinusIcon } from "@app/ui/components/icons";
import { cn } from "@app/ui/lib/utils";

function Checkbox({ className, ...props }: Omit<ComponentProps<typeof Control>, "children">) {
  return (
    <Control
      className={cn(
        "size-4.5 rounded-md border-0 bg-muted-foreground/75 transition-colors hover:bg-muted-foreground data-checked:bg-primary data-indeterminate:bg-primary forced-colors:outline",
        className,
      )}
      {...props}
    >
      <CheckboxIndicator className="group/check">
        <CheckIcon className="size-3.5 group-data-indeterminate/check:hidden" />
        <MinusIcon className="hidden size-3.5 group-data-indeterminate/check:block" />
      </CheckboxIndicator>
    </Control>
  );
}

export { Checkbox };
