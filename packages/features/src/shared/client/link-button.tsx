import { buttonVariants } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { cloneElement, type ReactElement, type ReactNode } from "react";

/** A link the app made with its router, looking like a button. */
export function LinkButton({
  link,
  variant = "outline",
  size,
  className,
  children,
}: {
  link: ReactElement<Record<string, unknown>>;
  variant?: "default" | "outline" | "secondary" | "ghost" | "link";
  size?: "default" | "xs" | "sm" | "lg";
  className?: string;
  children: ReactNode;
}) {
  return cloneElement(
    link,
    {
      "data-slot": "button",
      "data-variant": variant === "default" ? "solid" : variant,
      className: cn(buttonVariants({ variant, size }), className),
    },
    children,
  );
}
