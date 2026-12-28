import { Button } from "@app/ui/components/button";
import type { ReactElement, ReactNode } from "react";
import { LinkButton } from "@app/features/shared/client/link-button";
import { RestingLine } from "@app/features/shared/client/sketch/scribble";

/** Route-level recovery without displaying exception text or meeting data. */
export function TroublePage({
  title,
  children,
  home,
  onRetry,
}: {
  title: string;
  children: ReactNode;
  home: ReactElement<Record<string, unknown>>;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="grid h-full min-h-80 place-content-center justify-items-center gap-5 p-8 text-center"
    >
      <RestingLine lifted />
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{children}</p>
      <div className="flex gap-2">
        {onRetry && <Button onClick={onRetry}>Try again</Button>}
        <LinkButton link={home}>Back to Workspace</LinkButton>
      </div>
    </div>
  );
}
