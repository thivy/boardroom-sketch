import type { SketchPage, SketchStroke } from "@app/contracts";
import { memo, useMemo } from "react";
import { createStore } from "@app/features/shared/client/create-store";
import { pencilVar } from "@app/features/shared/client/theme";
import { FLOW_TYPES } from "@app/features/shared/flow/flow-model";

const WIDTH = 320;
const HEIGHT = 190;
const OUTCOME_Y = { agreed: 0.16, open: 0.44, contested: 0.7, dropped: 0.9 } as const;

const spread = (index: number, count: number) => HEIGHT * ((index + 1) / (count + 1));

function settledPaths(page: SketchPage) {
  const topics = new Set(page.strokes.map(([, topic]) => topic)).size;
  const types = FLOW_TYPES.filter((type) => page.strokes.some(([, , t]) => t === type));
  const voices = Math.max(1, page.speakerCount);
  const gatesOf = ([speaker, topic, type, outcome]: SketchStroke) => [
    `s${speaker}`,
    `t${topic}`,
    type,
    outcome,
  ];
  const through = new Map<string, number>();
  for (const gate of page.strokes.flatMap(gatesOf)) through.set(gate, (through.get(gate) ?? 0) + 1);
  const seen = new Map<string, number>();
  // Strokes side by side at a gate, not on top of each other, or a busy page would look empty.
  const lane = (gate: string, room: number) => {
    const count = seen.get(gate) ?? 0;
    seen.set(gate, count + 1);
    const step = Math.min(2.6, room / (through.get(gate) ?? 1));
    return (count % 2 === 0 ? 1 : -1) * Math.ceil(count / 2) * step;
  };
  return page.strokes.map(([speaker, topic, type, outcome], index) => {
    const a = (spread(speaker, voices) + lane(`s${speaker}`, 20)).toFixed(1);
    const b = (spread(topic, topics) + lane(`t${topic}`, (HEIGHT * 0.8) / topics)).toFixed(1);
    const c = (
      spread(
        types.findIndex((t) => t === type),
        types.length,
      ) + lane(type, (HEIGHT * 0.8) / types.length)
    ).toFixed(1);
    const d = (HEIGHT * OUTCOME_Y[outcome] + lane(outcome, 46)).toFixed(1);
    return {
      key: String(index),
      colour: speaker,
      outcome,
      // The same midpoint bends as streamThrough, without sampling dozens of points per stroke.
      d: `M14 ${a}C66 ${a} 66 ${b} 118 ${b}C161 ${b} 161 ${c} 204 ${c}C255 ${c} 255 ${d} 306 ${d}`,
    };
  });
}

/** A meeting as a small drawing of its own, so it can be recognised. */
export const PageDrawing = memo(function PageDrawing({
  page,
  className,
}: {
  page: SketchPage;
  className?: string;
}) {
  const drawing = useMemo(() => createStore({ ready: false }), []);
  const ready = drawing.useStore((state) => state.ready);
  return (
    <svg
      ref={(element) => {
        if (!element || ready) return;
        if (typeof IntersectionObserver === "undefined") {
          drawing.set({ ready: true });
          return;
        }
        const observer = new IntersectionObserver(
          ([entry]) => {
            if (entry.isIntersecting) drawing.set({ ready: true });
          },
          { rootMargin: "160px" },
        );
        observer.observe(element);
        return () => observer.disconnect();
      }}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {ready &&
        settledPaths(page).map((stroke) => (
          <path
            key={stroke.key}
            d={stroke.d}
            strokeWidth={stroke.outcome === "agreed" ? 1.7 : 1.2}
            opacity={stroke.outcome === "dropped" ? 0.35 : stroke.outcome === "agreed" ? 0.95 : 0.8}
            strokeDasharray={stroke.outcome === "dropped" ? "7 5" : undefined}
            stroke={
              stroke.outcome === "agreed"
                ? "var(--ink)"
                : stroke.outcome === "contested"
                  ? "var(--red)"
                  : stroke.outcome === "dropped"
                    ? "var(--graphite)"
                    : pencilVar(stroke.colour)
            }
          />
        ))}
    </svg>
  );
});
