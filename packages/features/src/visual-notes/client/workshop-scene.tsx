"use client";

import { bounds, regionClasses } from "@app/features/shared/client/region";
import type { BoardCard, NotePhoto } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { cn, vars } from "@app/ui/lib/utils";
import { bindDrag, dragThreshold } from "@ui-sdk/core";
import { useCallback, useId, useRef, type PointerEvent } from "react";
import { StickyFace } from "@app/features/visual-notes/client/sticky";
import { PhotoLayer } from "@app/features/visual-notes/client/workshop-layout";
import { arrow, moveCard, type Step } from "@app/features/visual-notes/client/workshop-model";
import { updateWorkshop, useWorkshop } from "@app/features/visual-notes/client/workshop-store";

function Arrows({ steps, path }: { steps: Step[]; path: string[] }) {
  const marker = useId();
  const nodes = new Map(steps.map((step) => [step.id, step]));
  const route = new Set(path.slice(1).map((id, i) => `${path[i]}:${id}`));
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
      <defs>
        <marker id={marker} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0 0 L6 3 L0 6 Z" fill="context-stroke" />
        </marker>
      </defs>
      {steps.map((step) =>
        step.next.map((id) => {
          const dest = nodes.get(id);
          if (!dest) return null;
          const line = arrow(step, dest);
          if (!line) return null;
          const active = route.has(`${step.id}:${id}`);
          return (
            <line
              key={id}
              {...line}
              strokeWidth={active ? 4 : 2}
              className={active ? "stroke-primary" : "stroke-graphite/70"}
              markerEnd={`url(#${marker})`}
            />
          );
        }),
      )}
    </svg>
  );
}

type Move = (card: BoardCard) => void;

const offsets: Record<string, [number, number]> = {
  ArrowLeft: [-0.02, 0],
  ArrowRight: [0.02, 0],
  ArrowUp: [0, -0.02],
  ArrowDown: [0, 0.02],
};

function Card({
  card,
  index,
  active,
  visited,
  move,
}: {
  card: BoardCard;
  index: number;
  active: boolean;
  visited: boolean;
  move?: Move;
}) {
  const stop = useRef<(() => void) | null>(null);
  const handle = useCallback(() => () => stop.current?.(), []);
  const busy = useWorkshop((s) => !!s.pending);
  function drag(event: PointerEvent<HTMLButtonElement>) {
    if (!move || busy || event.button !== 0 || !event.isPrimary) return;
    const { width, height } = event.currentTarget.parentElement!.getBoundingClientRect();
    const { clientX, clientY } = event;
    let preview: BoardCard | undefined;
    stop.current?.();
    stop.current = bindDrag(event.currentTarget, event.nativeEvent, {
      threshold: dragThreshold,
      cancelOnEscape: true,
      onMove: ({ x, y }) => {
        preview = moveCard(card, (x - clientX) / width, (y - clientY) / height);
        updateWorkshop({ drag: preview, selected: card.id });
      },
      onEnd: (_, canceled) => {
        if (preview && !canceled) move(preview);
        else updateWorkshop({ drag: null });
      },
    });
  }

  const className = cn(
    regionClasses,
    "rotate-(--angle) flex flex-col items-start justify-start overflow-hidden rounded-control border bg-card p-1.5 text-left text-xs font-medium whitespace-normal",
    !card.pinId && "border-dashed border-amber bg-secondary",
    card.paper && "rounded-none border-0 bg-transparent p-0",
    visited && "ring-2 ring-primary/60",
    active && "z-10 border-primary ring-2 ring-primary",
  );
  const content = card.paper ? (
    <StickyFace note={card} />
  ) : (
    <>
      <span className="text-[10px] leading-3 text-muted-foreground">
        {index + 1} · {card.pinId ? "From pin" : "Added"}
      </span>
      <span className="wrap-anywhere">{card.text}</span>
    </>
  );
  if (!move)
    return (
      <div className={className} style={bounds(card, card.angle)}>
        {content}
      </div>
    );
  return (
    <Button
      ref={handle}
      variant="bare"
      size="auto"
      className={cn(
        className,
        "cursor-grab touch-none hover:border-primary active:cursor-grabbing",
      )}
      style={bounds(card, card.angle)}
      title={card.text}
      aria-label={`Edit card ${index + 1}: ${card.text}`}
      aria-pressed={active}
      onClick={() => updateWorkshop({ selected: card.id })}
      onPointerDown={drag}
      onKeyDown={(event) => {
        const delta = offsets[event.key];
        if (!delta) return;
        event.preventDefault();
        if (!busy && !event.repeat) move(moveCard(card, ...delta));
      }}
    >
      {content}
    </Button>
  );
}

export function Scene({
  photo,
  steps,
  path,
  move,
}: {
  photo: NotePhoto;
  steps: Step[];
  path: string[];
  move?: Move;
}) {
  const drag = useWorkshop((s) => s.drag);
  const nodes = drag && move ? steps.map((step) => (step.id === drag.id ? drag : step)) : steps;
  const visited = new Set(path);
  const active = path.at(-1);
  const arrows = <Arrows steps={nodes} path={path} />;
  if (!move && (!nodes.length || !("pinId" in nodes[0]))) {
    return (
      <div className="ruled relative m-3 [container-type:size]">
        <PhotoLayer photo={photo}>
          {arrows}
          {nodes.map((step, index) => (
            <div
              key={step.id}
              className={cn(
                regionClasses,
                "rounded-sm ring-1 ring-card",
                visited.has(step.id) && "bg-primary/25 ring-2 ring-primary",
                step.id === active && "ring-4 ring-primary ring-offset-2",
              )}
              style={bounds(step)}
            >
              <span
                className={cn(
                  "absolute top-0 left-0 rounded-br-md bg-card px-1 text-xs font-semibold text-foreground",
                  visited.has(step.id) && "bg-primary text-primary-foreground",
                )}
              >
                {index + 1}
              </span>
            </div>
          ))}
        </PhotoLayer>
      </div>
    );
  }
  return (
    <div className="m-3 flex min-h-0 min-w-0 overflow-auto [container-type:size]">
      <div
        className="ruled relative m-auto w-[min(100cqw,var(--fit))] aspect-(--ratio) shrink-0 rounded-panel border bg-background"
        style={vars({
          "--fit": `${(100 * photo.width) / photo.height}cqh`,
          "--ratio": `${photo.width}/${photo.height}`,
        })}
      >
        {arrows}
        {nodes.map((step, i) =>
          "pinId" in step ? (
            <Card
              key={step.id}
              card={step}
              index={i}
              active={active === step.id}
              visited={visited.has(step.id)}
              move={move}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}
