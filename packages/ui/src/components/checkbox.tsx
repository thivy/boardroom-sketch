"use client";

import type { ComponentProps } from "react";
import { Checkbox as Control, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { CheckIcon, MinusIcon } from "@app/ui/components/icons";

function Checkbox(props: Omit<ComponentProps<typeof Control>, "children">) {
  return (
    <Control {...props}>
      <CheckboxIndicator className="group/check">
        <CheckIcon className="size-3 group-data-indeterminate/check:hidden" />
        <MinusIcon className="hidden size-3 group-data-indeterminate/check:block" />
      </CheckboxIndicator>
    </Control>
  );
}

export { Checkbox };
