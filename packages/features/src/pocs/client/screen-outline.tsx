import type { Poc } from "@app/contracts";
import { cn } from "@app/ui/lib/utils";
import { isWorking } from "@app/features/pocs/client/use-pocs";

const FRAME =
  "M6 7.5c14-1.2 33-.9 44.5-.2 1 9 .8 18-.2 26.7-14 1.1-30 .9-44.3.1C5 25 5.2 16 6 7.500z";
const STAND = "M22 41.500c4-.6 9-.6 13 0M28.5 34.500c.2 2.3.2 4.6-.1 6.8";
const INSIDE = "M12 15.500c6-.5 12-.4 17 0M12 21.500c10-.4 20-.3 30 0M12 27.500c5-.3 10-.3 15 0";

/** The outline of a small screen: pencilled while it is being built, in ink once it can be opened. */
export function ScreenOutline({
  state,
  className,
}: {
  state: Poc["state"] | "idea";
  className?: string;
}) {
  const ready = state === "ready";
  const working = state !== "idea" && isWorking({ state } as Poc);
  return (
    <svg
      viewBox="0 0 57 45"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(
        "h-5 w-6.5",
        ready ? "text-ink" : state === "failed" ? "text-red-pencil" : "text-graphite",
        className,
      )}
    >
      <path
        d={FRAME}
        strokeWidth={ready ? 3.2 : 2.2}
        strokeDasharray={working || state === "idea" ? "5 4" : undefined}
      />
      <path d={STAND} strokeWidth={ready ? 3 : 2} />
      {(working || ready) && (
        <path
          d={INSIDE}
          pathLength={1}
          strokeDasharray="1"
          strokeWidth={ready ? 2.8 : 2.2}
          className={
            working
              ? "animate-[draw_1.800s_ease-in-out_infinite]"
              : "animate-[draw_700ms_ease-out_both]"
          }
        />
      )}
    </svg>
  );
}
