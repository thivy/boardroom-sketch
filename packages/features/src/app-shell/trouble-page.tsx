import { Button } from "@app/ui/components/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import type { ReactElement, ReactNode } from "react";
import { LinkButton } from "../shared/client/link-button";
import { RestingLine } from "../shared/client/sketch/scribble";

/** Something could not be shown. It says what is safe and offers a way on, with the details folded away. */
export function TroublePage({
  title,
  children,
  detail,
  home,
  onRetry,
}: {
  title: string;
  children: ReactNode;
  detail?: string;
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
        <LinkButton link={home}>Back to the sketchbook</LinkButton>
      </div>
      {detail && (
        <Collapsible className="max-w-lg text-left text-[13px] text-muted-foreground">
          <CollapsibleTrigger className="mx-auto">Technical details</CollapsibleTrigger>
          <CollapsiblePanel>
            <pre className="mt-2 max-h-40 overflow-auto rounded-xl border p-3 font-mono text-xs whitespace-pre-wrap">
              {detail}
            </pre>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </div>
  );
}
