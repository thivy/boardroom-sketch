import { Toolbar as Root, ToolbarButton as Button } from "@ui-sdk/react/toolbar";
import type { ComponentProps, ReactNode } from "react";
import { buttonVariants } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";

export function Toolbar({ className, ...props }: ComponentProps<typeof Root>) {
  return <Root className={cn("floating-surface gap-1 p-1", className)} {...props} />;
}

export function ToolbarButton({
  className,
  title,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & { title: string; children: ReactNode }) {
  return (
    <Button
      title={title}
      aria-label={title}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-sm" }),
        "rounded-control aria-pressed:bg-control-hover",
        className,
      )}
      {...props}
    >
      <span className="sr-only">{title} </span>
      {children}
    </Button>
  );
}
