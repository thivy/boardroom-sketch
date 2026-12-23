"use client";

import type { ComponentProps } from "react";
import { Field as Root, FieldLabel as Label } from "@ui-sdk/react/field";
import { cn } from "@app/ui/lib/utils";

function Field({ className, ...props }: ComponentProps<typeof Root>) {
  return <Root className={cn("grid min-w-0 content-start gap-1", className)} {...props} />;
}

function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return (
    <Label className={cn("text-xs font-medium text-muted-foreground", className)} {...props} />
  );
}

export { Field, FieldLabel };
