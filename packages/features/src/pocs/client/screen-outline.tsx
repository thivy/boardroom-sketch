import type { Poc } from "@app/contracts";
import { PrototypeIcon } from "@app/ui/components/icons";
import { cn } from "@app/ui/lib/utils";
import { isWorking } from "@app/features/pocs/client/use-pocs";

/** The outline of a small screen: pencilled while it is being built, in ink once it can be opened. */
export function ScreenOutline({
  state,
  className,
}: {
  state: Poc["state"] | "idea";
  className?: string;
}) {
  const ready = state === "ready";
  const working = state !== "idea" && isWorking({ state });
  return (
    <PrototypeIcon
      className={cn(
        "size-5",
        ready ? "text-ink" : state === "failed" ? "text-red-pencil" : "text-graphite",
        working && "motion-safe:animate-pulse-soft",
        (working || state === "idea") && "[stroke-dasharray:3_1.5]",
        className,
      )}
    />
  );
}
