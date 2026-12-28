import type { Outcome } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { CheckIcon } from "@app/ui/components/icons";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { cn, vars } from "@app/ui/lib/utils";
import { memo, useCallback, useMemo, useRef, type ReactNode } from "react";
import {
  layoutFlow,
  type FlowLayout,
  type PlacedItem,
} from "@app/features/shared/flow/flow-layout";
import {
  OUTCOME_LABELS,
  TYPE_LABELS,
  type Flow,
  type FlowItem,
  type FlowStroke,
  type FlowTopic,
  type LooseLine,
} from "@app/features/shared/flow/flow-model";
import { Scratch } from "@app/features/shared/client/sketch/scribble";
import { pencilVar, usePalette } from "@app/features/shared/client/theme";
import { useSize } from "@app/features/shared/client/use-size";
import { FlowStreams } from "@app/features/shared/client/flow/flow-streams";
import { TYPE_ICONS } from "@app/features/shared/client/flow/icons";

export type FlowPath = { kind: "speaker" | "topic" | "type"; id: string };

export type FlowDrawingProps = {
  flow: Flow;
  loose?: readonly LooseLine[];
  /** One voice: no column for who is speaking. */
  solo?: boolean;
  selectedId?: string;
  path?: FlowPath;
  onSelectItem?: (item: FlowItem) => void;
  onSelectPath?: (path: FlowPath | undefined) => void;
  onClear?: () => void;
  expanded?: ReadonlySet<Outcome>;
  onExpand?: (outcome: Outcome) => void;
  /** Something small beside an item, such as the outline of its prototype. */
  itemExtra?: (item: FlowItem) => ReactNode;
  /** Something under a topic's name, such as what was decided about it last time. */
  topicExtra?: (topic: FlowTopic) => ReactNode;
  /** What a person signs with, beside what they inked. */
  signature?: string | null;
  /** The least room it takes; it grows with what is in it. */
  minHeight?: number;
  /** Take the height it needs, on a page that scrolls, instead of filling what it is given. */
  grows?: boolean;
  className?: string;
};

export const strokesOnPath = (strokes: readonly FlowStroke[], { kind, id }: FlowPath) =>
  strokes.filter((stroke) =>
    kind === "speaker"
      ? stroke.speaker === id
      : kind === "topic"
        ? stroke.topicId === id
        : stroke.type === id,
  );

const TITLE_CLASS: Record<Outcome, string> = {
  agreed: "font-ink text-[15px] text-ink",
  open: "text-sm text-foreground",
  contested: "text-sm font-medium text-red-pencil",
  dropped: "text-sm text-muted-foreground line-through decoration-1",
};

const Row = memo(function Row({
  item,
  left,
  roomy,
  selected,
  dimmed,
  order,
  extra,
  signature,
  onSelect,
}: {
  item: PlacedItem;
  left: number;
  roomy: boolean;
  selected: boolean;
  dimmed: boolean;
  order: number;
  extra: ReactNode;
  signature?: string | null;
  onSelect?: (item: FlowItem) => void;
}) {
  const Icon = TYPE_ICONS[item.type];
  const facts = [item.owner, item.due].filter(Boolean).join(" · ");
  return (
    <div
      className={cn(
        "absolute right-2 left-(--x) top-(--y) h-(--h) flex items-center transition-[top,opacity] duration-500",
        dimmed && "opacity-25",
      )}
      style={vars({ "--x": `${left + 10}px`, "--y": `${item.y}px`, "--h": `${item.height}px` })}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={(event) => {
          event.stopPropagation();
          onSelect?.(item);
        }}
        className={cn(
          "flex max-h-full min-w-0 items-center gap-2 rounded-md bg-background py-0.5 pr-3 pl-2 text-left transition-[background-color,box-shadow] hover:bg-card",
          selected && "bg-card ring-1 ring-highlight",
        )}
      >
        <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span
            key={item.outcome}
            className={cn(
              "block truncate pr-1.5 [animation-delay:var(--delay)]",
              TITLE_CLASS[item.outcome],
              "leading-[1.15]",
              item.outcome === "agreed" ? "animate-inked" : "animate-write",
            )}
            style={vars({ "--delay": `${Math.min(order * 45, 1_100)}ms` })}
          >
            {item.title}
          </span>
          {roomy && facts && (
            <span className="block truncate text-[12px] leading-tight text-muted-foreground">
              {facts}
            </span>
          )}
        </span>
        {!roomy && item.owner && (
          <span className="shrink-0 text-[12px] text-muted-foreground" title={facts}>
            {item.owner.split(" ")[0]}
          </span>
        )}
        {item.outcome === "contested" && <Scratch className="shrink-0" />}
        {item.byHand && item.outcome === "agreed" && (
          <span
            className="font-pencil inline-flex shrink-0 -rotate-6 items-center gap-1 text-lg leading-none text-ink"
            title="Confirmed by hand"
          >
            <CheckIcon aria-label="confirmed by hand" />
            {signature}
          </span>
        )}
        <span className="sr-only">
          , {OUTCOME_LABELS[item.outcome]}, {item.status.replaceAll("_", " ")}
        </span>
      </button>
      {extra}
    </div>
  );
});

/** Everything in the flow that has words: names, topics, kinds and outcomes, over the drawing. */
function Labels({
  layout,
  props,
  dimmed,
}: {
  layout: FlowLayout;
  props: FlowDrawingProps;
  dimmed: (item: FlowItem) => boolean;
}) {
  const { solo, path, onSelectPath, selectedId } = props;
  const { columns } = layout;
  const toggle = (next: FlowPath) => (event: React.MouseEvent) => {
    event.stopPropagation();
    onSelectPath?.(path?.kind === next.kind && path.id === next.id ? undefined : next);
  };
  const on = (kind: FlowPath["kind"], id: string) => path?.kind === kind && path.id === id;
  let order = 0;

  return (
    <>
      {!solo &&
        layout.speakers.map((speaker) => (
          <button
            key={speaker.key}
            type="button"
            aria-pressed={on("speaker", speaker.key)}
            onClick={toggle({ kind: "speaker", id: speaker.key })}
            className="absolute left-0 top-(--y) h-(--h) w-(--w) text-(color:--speaker) flex animate-rise items-center justify-end rounded-full px-2 text-right text-[13px] leading-tight font-semibold transition-[top] duration-500 hover:underline"
            style={vars({
              "--w": `${columns.speakers - 10}px`,
              "--y": `${speaker.y}px`,
              "--h": `${speaker.height}px`,
              "--speaker": pencilVar(speaker.colour),
            })}
          >
            <span className="line-clamp-2 break-words">{speaker.name}</span>
          </button>
        ))}

      {layout.topics.map((topic) => (
        <div
          key={topic.id}
          className="absolute left-(--x) top-(--y) flex -translate-x-1/2 -translate-y-full w-(--w) flex-col items-center transition-[top] duration-500"
          style={vars({
            "--x": `${columns.topics}px`,
            "--y": `${topic.y - 7}px`,
            "--w": `${columns.types - columns.topics - 26}px`,
          })}
        >
          {props.topicExtra?.(topic)}
          <button
            type="button"
            aria-pressed={on("topic", topic.id)}
            onClick={toggle({ kind: "topic", id: topic.id })}
            className={cn(
              "max-w-full animate-rise truncate rounded-lg bg-card px-2 text-xs leading-5 hover:text-highlight aria-pressed:ring-1 aria-pressed:ring-ring",
              topic.kind === "topic" ? "font-semibold" : "text-muted-foreground",
            )}
          >
            {topic.title}
          </button>
        </div>
      ))}

      {layout.types.map(({ type, y }) => {
        const Icon = TYPE_ICONS[type];
        return (
          <button
            key={type}
            type="button"
            aria-pressed={on("type", type)}
            onClick={toggle({ kind: "type", id: type })}
            className="absolute left-(--x) top-(--y) flex -translate-x-1/2 -translate-y-full animate-rise items-center gap-1.5 rounded-lg bg-card px-2 text-xs leading-5 font-medium transition-[top] duration-500 hover:text-highlight aria-pressed:ring-1 aria-pressed:ring-ring"
            style={vars({ "--x": `${columns.types}px`, "--y": `${y - 7}px` })}
          >
            <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
            {TYPE_LABELS[type]}
          </button>
        );
      })}

      {layout.outcomes.map((group) => (
        <section key={group.outcome} aria-label={OUTCOME_LABELS[group.outcome]}>
          <h3
            className="absolute left-(--x) top-(--y) flex items-baseline gap-2 pl-3 text-[13px] font-semibold transition-[top] duration-500"
            style={vars({ "--x": `${columns.items + 10}px`, "--y": `${group.y + 4}px` })}
          >
            {OUTCOME_LABELS[group.outcome]}
            <span className="font-normal text-muted-foreground">
              {group.items.length + group.hidden}
            </span>
          </h3>
          {group.items.map((item) => (
            <Row
              key={item.id}
              item={item}
              left={columns.items}
              roomy={layout.roomy}
              selected={selectedId === item.id}
              dimmed={dimmed(item)}
              order={order++}
              extra={props.itemExtra?.(item)}
              signature={props.signature}
              onSelect={props.onSelectItem}
            />
          ))}
          {group.hidden > 0 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                props.onExpand?.(group.outcome);
              }}
              className="absolute left-(--x) top-(--y) rounded-full px-3 py-1 text-[13px] text-muted-foreground underline-offset-4 hover:underline"
              style={vars({
                "--x": `${columns.items + 10}px`,
                "--y": `${group.y + group.height - 30}px`,
              })}
            >
              and {group.hidden} earlier
            </button>
          )}
        </section>
      ))}
    </>
  );
}

/** Below this the flow scrolls sideways instead of squeezing its words together. */
const MIN_WIDTH = 740;

/**
 * The flow: who said what, what it was about, and where it landed. The words are ordinary buttons
 * over the streams, so all of it can be read and used without seeing the drawing.
 */
export function FlowDrawing(props: FlowDrawingProps) {
  const {
    flow,
    loose,
    solo,
    selectedId,
    path,
    expanded,
    minHeight = 420,
    grows,
    className,
  } = props;
  const palette = usePalette();
  const viewport = useRef<HTMLDivElement>(null);
  const { measure, width: roomX, height: roomY } = useSize();
  const measureViewport = useCallback(
    (element: HTMLDivElement | null) => {
      viewport.current = element;
      measure(element);
    },
    [measure],
  );
  const width = flow.items.length ? Math.max(MIN_WIDTH, roomX) : roomX;
  const height = grows ? minHeight : Math.max(minHeight, roomY);
  const layout = useMemo(
    () => (roomX > 0 ? layoutFlow(flow, { width, height, solo, expanded }) : undefined),
    [flow, width, height, solo, expanded, roomX],
  );
  const lit = useMemo(() => {
    if (selectedId) {
      return new Set(
        flow.strokes.filter((stroke) => stroke.itemId === selectedId).map((stroke) => stroke.id),
      );
    }
    return path ? new Set(strokesOnPath(flow.strokes, path).map((stroke) => stroke.id)) : undefined;
  }, [flow, selectedId, path]);
  const litItems = useMemo(
    () =>
      path
        ? new Set(strokesOnPath(flow.strokes, path).map((stroke) => stroke.itemId))
        : selectedId
          ? new Set([selectedId])
          : undefined,
    [flow, path, selectedId],
  );

  return (
    <div className={cn("relative flex flex-col", !grows && "h-full min-h-0", className)}>
      {layout && layout.width > roomX && (
        <div className="sticky top-0 z-10 flex shrink-0 justify-between gap-2 bg-background px-3 py-1">
          <Button variant="outline" onClick={() => viewport.current?.scrollTo({ left: 0 })}>
            {solo ? "Start" : "Speakers"}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              viewport.current?.querySelector("h3")?.scrollIntoView({
                block: "center",
                inline: "start",
              })
            }
          >
            Outcomes
          </Button>
        </div>
      )}
      <ScrollArea
        ref={measureViewport}
        className={grows ? undefined : "flex-1"}
        orientation="both"
        aria-label="Flow drawing"
      >
        {layout && (
          <div
            className="relative w-(--w) h-(--h)"
            style={vars({ "--w": `${layout.width}px`, "--h": `${layout.height}px` })}
            onClick={() => props.onClear?.()}
          >
            <FlowStreams
              layout={layout}
              loose={loose ?? []}
              lit={lit}
              palette={palette}
              solo={solo}
            />
            <Labels
              layout={layout}
              props={props}
              dimmed={(item) => litItems !== undefined && !litItems.has(item.id)}
            />
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
