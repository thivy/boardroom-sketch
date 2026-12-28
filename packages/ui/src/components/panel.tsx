import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import type { ComponentProps } from "react";
import { cn } from "@app/ui/lib/utils";

const surfaces = {
  raised: "panel-surface",
  shelf: "rounded-panel bg-shelf",
  sticky: "sticky-surface",
};

export function Panel({
  className,
  render,
  variant = "raised",
  ...props
}: ComponentProps<"section"> & { render?: RenderProp; variant?: keyof typeof surfaces }) {
  return renderElement(
    "section",
    {
      "data-slot": "panel",
      className: cn("min-w-0 text-sm", surfaces[variant], className),
      ...props,
    },
    render,
  );
}

export function PanelHeader({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      data-slot="panel-header"
      className={cn("flex items-center justify-between gap-3 px-5 pt-5", className)}
      {...props}
    />
  );
}

export function PanelTitle({ className, ...props }: ComponentProps<"h2">) {
  return (
    <h2
      data-slot="panel-title"
      className={cn("text-base font-semibold tracking-tight", className)}
      {...props}
    />
  );
}

export function PanelBody({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="panel-body" className={cn("grid gap-4 p-5", className)} {...props} />;
}

export function PanelFooter({ className, ...props }: ComponentProps<"footer">) {
  return (
    <footer
      data-slot="panel-footer"
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-b-panel bg-muted/50 px-5 py-4",
        className,
      )}
      {...props}
    />
  );
}
