import { isInInk, outcomeOf, type GraphNode, type PersonRef } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { CheckIcon } from "@app/ui/components/icons";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { cn, vars } from "@app/ui/lib/utils";
import type { KeyboardEvent, PointerEvent, ReactElement, ReactNode } from "react";
import { createStore } from "@app/features/shared/client/create-store";
import { handPath } from "@app/features/shared/client/sketch/scribble";
import { prefersStill } from "@app/features/shared/client/theme";
import { useEdit } from "@app/features/graph/client/use-graph";

const HOLD_MS = 900;
/** Let go before this and it was only a click. */
const CLICK_MS = 260;

const press = createStore({
  /** The item being pressed, and how much of it has been inked, from 0 to 1. */
  nodeId: undefined as string | undefined,
  amount: 0,
  /** An action nobody owns was pressed; it asks who is taking it on. */
  askingFor: undefined as string | undefined,
});

let frame = 0;
let pressedAt = 0;

function begin(nodeId: string, finish: () => void) {
  cancelAnimationFrame(frame);
  pressedAt = performance.now();
  press.set({ nodeId, amount: 0 });
  const step = (now: number) => {
    const held = now - pressedAt - CLICK_MS;
    const amount = Math.min(1, Math.max(0, held / (HOLD_MS - CLICK_MS)));
    if (amount !== press.get().amount) press.set({ amount });
    if (amount < 1) frame = requestAnimationFrame(step);
    else {
      press.set({ nodeId: undefined, amount: 0 });
      finish();
    }
  };
  frame = requestAnimationFrame(step);
}

function release() {
  cancelAnimationFrame(frame);
  if (press.get().nodeId) press.set({ nodeId: undefined, amount: 0 });
}

const wasHeld = () => performance.now() - pressedAt > CLICK_MS;

const nameOf = (person: { key: string; name: string }): PersonRef => ({
  speakerId: person.key.startsWith("name:") ? "" : person.key,
  speaker: person.name,
});

type Speakers = readonly { key: string; name: string }[];
type InkProps = { node: GraphNode; occurrenceId: number; speakers: Speakers };

/** Whether there is anything left for a person to put in ink. */
export function canInk(node: GraphNode) {
  const lands = node.type === "proposal" || node.type === "decision" || node.type === "action";
  return (
    lands && outcomeOf(node.status) !== "dropped" && !(node.origin === "human" && isInInk(node))
  );
}

function useInk({ node, occurrenceId }: Omit<InkProps, "speakers">) {
  const edit = useEdit(occurrenceId);
  const needsOwner =
    node.type === "action" && !node.people.some((person) => person.role === "owner");
  return {
    edit,
    finish: () => {
      if (needsOwner) press.set({ askingFor: node.id });
      else edit.mutate({ action: "ink", nodeId: node.id });
    },
  };
}

/** Asks who takes an action on, beside whatever was pressed. */
function OwnerQuestion({
  node,
  occurrenceId,
  speakers,
  children,
}: InkProps & { children: ReactElement<Record<string, unknown>> }) {
  const edit = useEdit(occurrenceId);
  const asking = press.useStore((state) => state.askingFor === node.id);
  return (
    <Popover open={asking} onOpenChange={(open) => !open && press.set({ askingFor: undefined })}>
      <PopoverTrigger render={children} />
      <PopoverContent className="w-64">
        <PopoverTitle className="font-ink text-lg font-medium text-ink">
          Who is taking this on?
        </PopoverTitle>
        <div className="grid gap-1">
          {speakers.map((speaker) => (
            <Button
              key={speaker.key}
              variant="ghost"
              className="justify-start"
              onClick={() => {
                press.set({ askingFor: undefined });
                edit.mutate({ action: "ink", nodeId: node.id, owner: nameOf(speaker) });
              }}
            >
              {speaker.name || "Unknown speaker"}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Press to ink, as a button of its own: hold it with the mouse, a finger, Enter or Space. People who
 * asked for less motion only have to press it.
 */
export function PressToInk({ className, ...props }: InkProps & { className?: string }) {
  const { node } = props;
  const { edit, finish } = useInk(props);
  const amount = press.useStore((state) => (state.nodeId === node.id ? state.amount : 0));
  if (!canInk(node)) return null;

  const start = () => (prefersStill() ? finish() : begin(node.id, finish));
  return (
    <OwnerQuestion {...props}>
      <button
        type="button"
        disabled={edit.isPending}
        aria-label={`Hold to confirm: ${node.title}`}
        onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          if (!event.repeat) start();
        }}
        onKeyUp={release}
        onBlur={release}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => event.preventDefault()}
        className={cn(
          "relative shrink-0 touch-none overflow-hidden rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors select-none hover:bg-control-hover hover:text-highlight",
          amount > 0 && "bg-control-hover",
          className,
        )}
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-(--progress) bg-ink"
          style={vars({ "--progress": `${amount * 100}%` })}
        />
        <span className={cn("relative", amount > 0.45 && "text-background")}>
          {edit.isPending ? "Confirming…" : "Hold to confirm"}
        </span>
      </button>
    </OwnerQuestion>
  );
}

/**
 * An item's own words, which ink under the finger that holds them. A click opens the item. The button
 * beside them does the same for a keyboard.
 */
export function Inkable({
  className,
  detail,
  onSelect,
  extra,
  ...props
}: InkProps & {
  className: string;
  detail?: ReactNode;
  onSelect: (id: string) => void;
  /** Another way to finish it, such as saying a question was answered. */
  extra?: ReactNode;
}) {
  const { node } = props;
  const { finish } = useInk(props);
  const amount = press.useStore((state) => (state.nodeId === node.id ? state.amount : 0));
  const inkable = canInk(node);

  return (
    <div className="group/ink relative -mx-2.5 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-muted">
      <button
        type="button"
        className="block w-full touch-manipulation text-left wrap-anywhere select-none"
        title={inkable ? "Click to see the original words. Hold to confirm." : undefined}
        onPointerDown={(event) => {
          if (!inkable || event.button !== 0 || prefersStill()) return;
          begin(node.id, finish);
        }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onContextMenu={(event) => inkable && event.preventDefault()}
        onClick={(event) => {
          if (event.detail > 0 && inkable && !prefersStill() && wasHeld()) return;
          onSelect(node.id);
        }}
      >
        <span className={cn("relative block", className)}>
          {node.title}
          {node.origin === "human" && isInInk(node) && (
            <span className="ms-1 inline-flex align-middle" title="Confirmed by hand">
              <CheckIcon aria-label="confirmed by hand" />
            </span>
          )}
          {amount > 0 && (
            <>
              <span
                aria-hidden="true"
                className="absolute inset-0 text-ink [clip-path:inset(-10%_var(--remaining)_-10%_0)]"
                style={vars({ "--remaining": `${(1 - amount) * 100}%` })}
              >
                {node.title}
              </span>
              <svg
                viewBox="0 0 200 8"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-1 h-1.5 w-full text-ink"
              >
                <path
                  d={handPath([1, 4], [199, 4], node.id, 2)}
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={1 - amount}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </>
          )}
        </span>
        {detail && (
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            {detail}
          </span>
        )}
      </button>
      <span className="absolute right-1.5 bottom-1 flex gap-1.5">
        {extra && (
          <span className="opacity-0 transition-opacity group-hover/ink:opacity-100 focus-within:opacity-100">
            {extra}
          </span>
        )}
        {/* For a keyboard; with a pointer the words themselves are held. */}
        <PressToInk
          {...props}
          className="pointer-events-none bg-popover opacity-0 focus-visible:opacity-100"
        />
      </span>
    </div>
  );
}
