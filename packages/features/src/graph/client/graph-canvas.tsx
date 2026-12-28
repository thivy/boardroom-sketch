import { EDGE_RULES, OUTCOMES, type MeetingGraph } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { cn, vars } from "@app/ui/lib/utils";
import { Circle, Line } from "@visx/shape";
import { Zoom } from "@visx/zoom";
import { MaximizeIcon, MinusIcon, PlusIcon } from "@app/ui/components/icons";
import { useId, useMemo, useRef, useSyncExternalStore } from "react";
import { useSize } from "@app/features/shared/client/use-size";
import { OUTCOME_LABELS } from "@app/features/shared/flow/flow-model";
import { createForceGraph } from "@app/features/graph/client/force-graph";
import {
  edgeLabel,
  FAMILY_VISUALS,
  NODE_VISUALS,
  OUTCOME_COLORS,
  outcomeOfNode,
} from "@app/features/graph/client/visuals";

export type GraphCanvasProps = {
  graph: MeetingGraph;
  selectedId?: string;
  onSelect: (id: string | undefined) => void;
};

function ForceGraph({
  graph,
  selectedId,
  onSelect,
  width,
  height,
}: GraphCanvasProps & { width: number; height: number }) {
  const uid = useId().replaceAll(":", "");
  const model = useMemo(() => createForceGraph(graph, width, height), [graph, width, height]);
  useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const drag = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const pan = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const active = model.getHovered() ?? selectedId;
  const linked = active ? model.adjacency.get(active) : undefined;
  const families = [...new Set(model.links.map(({ edge }) => edge?.family ?? "struct"))];

  return (
    <Zoom<SVGSVGElement>
      key={`${width}x${height}`}
      width={width}
      height={height}
      initialTransformMatrix={model.initialTransform}
      scaleXMin={0.05}
      scaleXMax={3}
      scaleYMin={0.05}
      scaleYMax={3}
    >
      {(zoom) => (
        <>
          <svg
            ref={zoom.containerRef}
            className="size-full touch-none select-none"
            role="group"
            aria-label="Meeting relationship graph"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) {
                event.currentTarget.setPointerCapture(event.pointerId);
                pan.current = { x: event.clientX, y: event.clientY, moved: false };
                zoom.dragStart(event);
              }
            }}
            onPointerMove={(event) => {
              if (drag.current) {
                const bounds = event.currentTarget.getBoundingClientRect();
                const point = zoom.applyInverseToPoint({
                  x: event.clientX - bounds.left,
                  y: event.clientY - bounds.top,
                });
                if (
                  Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) > 3
                ) {
                  drag.current.moved = true;
                }
                if (drag.current.moved) model.pin(drag.current.id, point.x, point.y);
              } else if (pan.current) {
                if (Math.hypot(event.clientX - pan.current.x, event.clientY - pan.current.y) > 3) {
                  pan.current.moved = true;
                }
                zoom.dragMove(event);
              }
            }}
            onPointerUp={() => {
              if (drag.current) {
                const { id, moved } = drag.current;
                model.release(id);
                if (!moved) onSelect(id === selectedId ? undefined : id);
                drag.current = null;
              } else if (pan.current) {
                zoom.dragEnd();
                if (!pan.current.moved) onSelect(undefined);
                pan.current = null;
              } else {
                onSelect(undefined);
              }
            }}
            onPointerCancel={() => {
              if (drag.current) model.release(drag.current.id);
              drag.current = null;
              pan.current = null;
              zoom.dragEnd();
            }}
          >
            <defs>
              {families.map((family) => (
                <marker
                  key={family}
                  id={`${uid}-${family}`}
                  viewBox="0 0 10 10"
                  refX="25"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={FAMILY_VISUALS[family].color} />
                </marker>
              ))}
            </defs>
            <g transform={zoom.toString()}>
              {model.links.map(({ edge, source, target }) => {
                const touching = !active || source.id === active || target.id === active;
                const visual = FAMILY_VISUALS[edge?.family ?? "struct"];
                return (
                  <g
                    key={edge?.id ?? `topic:${source.id}:${target.id}`}
                    opacity={touching ? 0.9 : 0.12}
                  >
                    <Line
                      from={source}
                      to={target}
                      stroke={visual.color}
                      strokeWidth={touching && active ? 2 : 1.4}
                      strokeDasharray={edge?.origin === "inferred" ? "5 4" : visual.dash}
                      markerEnd={
                        !edge || EDGE_RULES[edge.type].symmetric
                          ? undefined
                          : `url(#${uid}-${edge.family})`
                      }
                    />
                    <text
                      x={(source.x + target.x) / 2}
                      y={(source.y + target.y) / 2 - 5}
                      textAnchor="middle"
                      fill={visual.color}
                      fontSize={10}
                      paintOrder="stroke"
                      stroke="var(--bg)"
                      strokeWidth="4"
                    >
                      {edge ? edgeLabel(edge.type) : "about"}
                    </text>
                  </g>
                );
              })}
              {model.nodes.map(({ node, x, y }) => {
                const outcome = outcomeOfNode(node);
                const dimmed = active && node.id !== active && !linked?.has(node.id);
                const selected = node.id === selectedId;
                const title = node.title.length > 32 ? `${node.title.slice(0, 31)}…` : node.title;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${x},${y})`}
                    opacity={dimmed ? 0.2 : 1}
                    role="button"
                    tabIndex={0}
                    aria-label={`${NODE_VISUALS[node.type].label}: ${node.title}, ${OUTCOME_LABELS[outcome]}`}
                    aria-pressed={selected}
                    className="cursor-grab focus:outline-none focus-visible:[&>circle]:stroke-highlight focus-visible:[&>circle]:stroke-[4px] active:cursor-grabbing"
                    onPointerEnter={() => model.hover(node.id)}
                    onPointerLeave={() => model.hover(undefined)}
                    onFocus={() => model.hover(node.id)}
                    onBlur={() => model.hover(undefined)}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                      drag.current = {
                        id: node.id,
                        x: event.clientX,
                        y: event.clientY,
                        moved: false,
                      };
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(selected ? undefined : node.id);
                      }
                    }}
                  >
                    <title>{node.title}</title>
                    <Circle
                      r={node.type === "topic" ? 23 : 17}
                      fill={outcome === "agreed" ? OUTCOME_COLORS[outcome] : "var(--bg)"}
                      stroke={selected ? "var(--highlight)" : OUTCOME_COLORS[outcome]}
                      strokeWidth={selected ? 3 : 2}
                      strokeDasharray={outcome === "dropped" ? "3 3" : undefined}
                    />
                    <text
                      y={node.type === "topic" ? 38 : 32}
                      textAnchor="middle"
                      fill="var(--ink)"
                      fontSize="12"
                      fontWeight={selected ? 700 : 500}
                      paintOrder="stroke"
                      stroke="var(--bg)"
                      strokeWidth="4"
                    >
                      {title}
                    </text>
                    <text
                      y={node.type === "topic" ? 53 : 47}
                      textAnchor="middle"
                      fill="var(--graphite)"
                      fontSize="10"
                      paintOrder="stroke"
                      stroke="var(--bg)"
                      strokeWidth="3"
                    >
                      {NODE_VISUALS[node.type].label} · {OUTCOME_LABELS[outcome]}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
          <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[70%] flex-wrap gap-x-3 gap-y-1 rounded-xl border bg-card/80 px-3 py-2 text-[11px] text-muted-foreground backdrop-blur">
            {families.map((family) => (
              <span key={family} className="inline-flex items-center gap-1.5">
                <span
                  className="h-0.5 w-4 rounded-full bg-(--edge)"
                  style={vars({ "--edge": FAMILY_VISUALS[family].color })}
                />
                {FAMILY_VISUALS[family].label}
              </span>
            ))}
            {OUTCOMES.map((outcome) => (
              <span key={outcome} className="inline-flex items-center gap-1.5">
                <span
                  className={cn(
                    "size-2.5 rounded-full border-[1.5px] border-(--outcome)",
                    outcome === "agreed" && "bg-(--outcome)",
                    outcome === "dropped" && "border-dashed",
                  )}
                  style={vars({ "--outcome": OUTCOME_COLORS[outcome] })}
                />
                {OUTCOME_LABELS[outcome]}
              </span>
            ))}
          </div>
          <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-xl border bg-card/80 p-1 backdrop-blur">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Zoom out"
              onClick={() => zoom.scale({ scaleX: 0.8, scaleY: 0.8 })}
            >
              <MinusIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Zoom in"
              onClick={() => zoom.scale({ scaleX: 1.25, scaleY: 1.25 })}
            >
              <PlusIcon />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => zoom.setTransformMatrix(model.fit())}>
              <MaximizeIcon /> Fit
            </Button>
          </div>
        </>
      )}
    </Zoom>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  const { measure, width, height } = useSize();
  return (
    <div ref={measure} className="relative h-full min-h-0 overflow-hidden rounded-[inherit]">
      {width > 0 && height > 0 && <ForceGraph {...props} width={width} height={height} />}
    </div>
  );
}
