"use client";

import type { ComponentProps } from "react";
import { Field as Root, FieldLabel } from "@ui-sdk/react/field";
import { cn } from "@app/ui/lib/utils";

function Field({ className, ...props }: ComponentProps<typeof Root>) {
  return <Root className={cn("min-w-0 gap-2", className)} {...props} />;
}

export { Field, FieldLabel };
