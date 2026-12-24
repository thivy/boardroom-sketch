import type { Outcome } from "@app/contracts";
import { cn } from "@app/ui/lib/utils";
import { memo, useMemo, type ReactNode } from "react";
import { layoutFlow, type FlowLayout, type PlacedItem } from "../../flow/flow-layout";
import {
  OUTCOME_LABELS,
  TYPE_LABELS,
  type Flow,
  type FlowItem,
  type FlowStroke,
  type FlowTopic,
} from "../../flow/flow-model";
import { createFlowScene, type LooseLine } from "../sketch/flow-scene";
import { Scratch } from "../sketch/scribble";
import { pencilVar, prefersStill, usePalette } from "../theme";
import { useSize } from "../use-size";
import { TYPE_ICONS } from "./icons";

export type FlowPath = { kind: "speaker" | "topic" | "type"; id: string };

export type FlowDrawingProps = {
  flow: Flow;
  loose?: readonly LooseLine[];
  /** One voice: no column for who is speaking. */
  solo?: boolean;
  /** Opened rather than watched, so everything is drawn at once. */
  quick?: boolean;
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
        "absolute right-2 flex items-center transition-[top,opacity] duration-500",
        dimmed && "opacity-25",
      )}
      style={{ left: left + 10, top: item.y, height: item.height }}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={(event) => {
          event.stopPropagation();
          onSelect?.(item);
        }}
        className={cn(
          "flex max-h-full min-w-0 items-center gap-2 rounded-md bg-background py-0.5 pr-3 pl-2 text-left transition-[background-color,box-shadow] hover:bg-card hover:shadow-control",
          selected && "bg-card shadow-control ring-1 ring-highlight",
        )}
      >
        <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span
            key={item.outcome}
            className={cn(
              "block truncate pr-1.5",
              TITLE_CLASS[item.outcome],
              "leading-[1.15]",
              item.outcome === "agreed" ? "animate-inked" : "animate-write",
            )}
            style={{ animationDelay: `${Math.min(order * 45, 1_100)}ms` }}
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
            className="font-pencil -rotate-6 shrink-0 text-lg leading-none text-ink"
            title="Confirmed by hand"
          >
            ✓ {signature || ""}
            <span className="sr-only">confirmed by hand</span>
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
            className="absolute flex animate-rise items-center justify-end rounded-full px-2 text-right text-[13px] leading-tight font-semibold transition-[top] duration-500 hover:underline"
            style={{
              left: 0,
              width: columns.speakers - 10,
              top: speaker.y,
              height: speaker.height,
              color: pencilVar(speaker.colour),
            }}
          >
            <span className="line-clamp-2 break-words">{speaker.name}</span>
          </button>
        ))}

      {layout.topics.map((topic) => (
        <div
          key={topic.id}
          className="absolute flex -translate-x-1/2 -translate-y-full flex-col items-center transition-[top] duration-500"
          style={{
            left: columns.topics,
            top: topic.y - 7,
            width: columns.types - columns.topics - 26,
          }}
        >
          {props.topicExtra?.(topic)}
          <button
            type="button"
            aria-pressed={on("topic", topic.id)}
            onClick={toggle({ kind: "topic", id: topic.id })}
            className={cn(
              "max-w-full animate-rise truncate rounded-lg bg-card px-2 text-xs leading-5 shadow-control hover:text-highlight aria-pressed:ring-1 aria-pressed:ring-ring",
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
            className="absolute flex -translate-x-1/2 -translate-y-full animate-rise items-center gap-1.5 rounded-lg bg-card px-2 text-xs leading-5 font-medium shadow-control transition-[top] duration-500 hover:text-highlight aria-pressed:ring-1 aria-pressed:ring-ring"
            style={{ left: columns.types, top: y - 7 }}
          >
            <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
            {TYPE_LABELS[type]}
          </button>
        );
      })}

      {layout.outcomes.map((group) => (
        <section key={group.outcome} aria-label={OUTCOME_LABELS[group.outcome]}>
          <h3
            className="absolute flex items-baseline gap-2 pl-3 text-[13px] font-semibold transition-[top] duration-500"
            style={{ left: columns.items + 10, top: group.y + 4 }}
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
              className="absolute rounded-full px-3 py-1 text-[13px] text-muted-foreground underline-offset-4 hover:underline"
              style={{ left: columns.items + 10, top: group.y + group.height - 30 }}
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
 * The flow: who said what, what it was about, and where it landed. The strokes are drawn on a canvas and
 * the words are ordinary buttons over it, so all of it can be read and used without seeing the drawing.
 */
export function FlowDrawing(props: FlowDrawingProps) {
  const {
    flow,
    loose,
    solo,
    quick,
    selectedId,
    path,
    expanded,
    minHeight = 420,
    grows,
    className,
  } = props;
  const palette = usePalette();
  const { measure, width: roomX, height: roomY } = useSize();
  const scene = useMemo(
    () => ({ current: undefined as ReturnType<typeof createFlowScene> | undefined }),
    [],
  );

  const width = Math.max(MIN_WIDTH, roomX);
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
    <div
      ref={measure}
      className={cn("relative overflow-auto", !grows && "h-full min-h-0", className)}
    >
      {layout && (
        <div
          className="relative"
          style={{ width: layout.width, height: layout.height }}
          onClick={() => props.onClear?.()}
        >
          <canvas
            aria-hidden="true"
            className="absolute inset-0 size-full"
            // A new function on every render, so the drawing always hears how things stand now.
            ref={(canvas) => {
              if (!canvas) return;
              scene.current ??= createFlowScene(canvas);
              scene.current.setStill(prefersStill());
              scene.current.setPalette(palette);
              scene.current.sync({ layout, loose: loose ?? [], quick });
              scene.current.light(lit);
            }}
          />
          <Labels
            layout={layout}
            props={props}
            dimmed={(item) => litItems !== undefined && !litItems.has(item.id)}
          />
        </div>
      )}
    </div>
  );
}
