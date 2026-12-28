import { useCallback, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@app/ui/components/tooltip";
import { vars } from "@app/ui/lib/utils";
import { ScrollArea } from "@app/ui/components/scroll-area";
import type { Turn } from "@app/features/captions/client/transcript-pane";
import { createStore } from "@app/features/shared/client/create-store";
import { clockTime } from "@app/features/shared/client/format";
import { seekPlay } from "@app/features/shared/client/playback-store";
import { pencilVar } from "@app/features/shared/client/theme";

const STEP = 9;

export function Minimap({
  turns,
  current,
  colours,
  scroller,
  children,
}: {
  turns: readonly Turn[];
  current: number;
  colours: ReadonlyMap<string, number>;
  scroller: RefObject<HTMLDivElement | null>;
  children: (turn: Turn, colour: number) => ReactNode;
}) {
  const rail = useMemo(() => createStore({ capacity: 0 }), []);
  const capacity = rail.useStore((state) => state.capacity);
  const clearHighlight = useRef<() => void>(undefined);
  const measure = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      const observer = new ResizeObserver(([entry]) => {
        rail.set({ capacity: Math.max(1, Math.floor(entry.contentRect.height / STEP)) });
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
        clearHighlight.current?.();
      };
    },
    [rail],
  );
  const count = Math.min(capacity, turns.length);
  // The active slot represents the exact turn, even between sampled markers.
  const active =
    current < 0 ? -1 : Math.round((current * (count - 1)) / Math.max(1, turns.length - 1));
  const markers = Array.from(
    { length: count },
    (_, i) =>
      turns[i === active ? current : Math.round((i * (turns.length - 1)) / Math.max(1, count - 1))],
  );
  function jump(turn: Turn, highlight = false) {
    if (current >= 0) {
      seekPlay(turn.at);
      return;
    }
    const item = scroller.current?.querySelector(`[data-turn="${CSS.escape(turn.key)}"]`);
    if (!item) return;
    item.scrollIntoView({ block: "center" });
    if (!highlight) return;
    clearHighlight.current?.();
    item.toggleAttribute("data-jump", true);
    const timer = window.setTimeout(() => clearHighlight.current?.(), 500);
    clearHighlight.current = () => {
      window.clearTimeout(timer);
      item.removeAttribute("data-jump");
      clearHighlight.current = undefined;
    };
  }
  return (
    <div ref={measure} className="flex w-6 shrink-0 flex-col justify-center py-3">
      <div
        className="flex flex-col"
        onPointerMove={(event) => {
          if (event.buttons !== 1) return;
          const box = event.currentTarget.getBoundingClientRect();
          const index = Math.floor(((event.clientY - box.top) / box.height) * count);
          if (markers[index]) jump(markers[index]);
        }}
        onKeyDown={(event) => {
          const buttons = event.currentTarget.querySelectorAll("button");
          const index = Array.from(buttons).findIndex((button) => button === event.target);
          const next =
            event.key === "ArrowDown"
              ? index + 1
              : event.key === "ArrowUp"
                ? index - 1
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? count - 1
                    : undefined;
          if (next === undefined) return;
          event.preventDefault();
          buttons[next]?.focus();
        }}
      >
        {markers.map((turn, index) => {
          const colour = colours.get(turn.speaker) ?? 0;
          return (
            <Tooltip key={turn.key} delay={120}>
              <TooltipTrigger
                aria-label={`Jump to ${turn.name} at ${clockTime(turn.at)}`}
                aria-current={index === active ? "time" : undefined}
                tabIndex={index === 0 ? 0 : -1}
                className="h-[9px] w-full shrink-0 border-0 bg-transparent p-0 hover:bg-muted"
                onClick={() => jump(turn, true)}
              >
                <span
                  aria-hidden="true"
                  className="size-[6px] rounded-full bg-(--speaker) transition-transform duration-150 in-aria-[current=time]:scale-175"
                  style={vars({ "--speaker": pencilVar(colour) })}
                />
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="w-72 max-w-[min(20rem,85vw)] rounded-panel p-0 text-left font-normal whitespace-normal"
              >
                <ScrollArea className="max-h-[60dvh]" contentClassName="p-4" tabIndex={-1}>
                  {children(turn, colour)}
                </ScrollArea>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
