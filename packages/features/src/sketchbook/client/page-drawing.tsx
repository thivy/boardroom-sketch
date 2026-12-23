import type { SketchPage } from "@app/contracts";
import { memo } from "react";
import { pencilVar } from "../../shared/client/theme";
import { FLOW_TYPES } from "../../shared/flow/flow-model";
import { hash, seeded } from "../../shared/flow/hand";
import { SAMPLES, byHand, dawdle, streamThrough, type Line } from "../../shared/flow/line";

const WIDTH = 320;
const HEIGHT = 190;
const COLUMNS = { speakers: 14, topics: 118, types: 204, outcomes: 306 };
const OUTCOME_Y = { agreed: 0.16, open: 0.44, contested: 0.7, dropped: 0.9 } as const;

function pathOf(line: Line, every = 2) {
  let path = "";
  for (let index = 0; index < SAMPLES; index += every) {
    path += `${index === 0 ? "M" : "L"}${line[index * 2].toFixed(1)} ${line[index * 2 + 1].toFixed(1)}`;
  }
  return `${path}L${line.at(-2)!.toFixed(1)} ${line.at(-1)!.toFixed(1)}`;
}

const spread = (index: number, count: number) => HEIGHT * ((index + 1) / (count + 1));

/** Strokes that never settled, for a meeting nobody has asked the app to understand. */
function loosePaths(page: SketchPage) {
  const { id, captionCount, speakers } = page.occurrence;
  const random = seeded(hash(`page:${id}`));
  const voices = Math.max(1, speakers.length);
  return Array.from({ length: Math.min(26, 3 + Math.ceil(captionCount / 7)) }, (_, index) => {
    const speaker = Math.floor(random() * voices);
    const from = { x: COLUMNS.speakers, y: spread(speaker, voices) };
    return {
      key: String(index),
      colour: speaker,
      d: pathOf(dawdle(from, 70 + random() * 170, 46, `${id}:${index}`)),
    };
  });
}

function settledPaths(page: SketchPage) {
  const topics = [...new Set(page.strokes.map((stroke) => stroke.topic))];
  const types = FLOW_TYPES.filter((type) => page.strokes.some((stroke) => stroke.type === type));
  const voices = Math.max(1, page.occurrence.speakers.length);
  const gatesOf = (stroke: SketchPage["strokes"][number]) => [
    `s${stroke.speaker}`,
    `t${stroke.topic}`,
    stroke.type,
    stroke.outcome,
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
  return page.strokes.map((stroke, index) => {
    const line = streamThrough([
      { x: COLUMNS.speakers, y: spread(stroke.speaker, voices) + lane(`s${stroke.speaker}`, 20) },
      {
        x: COLUMNS.topics,
        y:
          spread(topics.indexOf(stroke.topic), topics.length) +
          lane(`t${stroke.topic}`, (HEIGHT * 0.8) / topics.length),
      },
      {
        x: COLUMNS.types,
        y:
          spread(types.indexOf(stroke.type as (typeof types)[number]), types.length) +
          lane(stroke.type, (HEIGHT * 0.8) / types.length),
      },
      { x: COLUMNS.outcomes, y: HEIGHT * OUTCOME_Y[stroke.outcome] + lane(stroke.outcome, 46) },
    ]);
    return {
      key: String(index),
      colour: stroke.speaker,
      outcome: stroke.outcome,
      d: pathOf(
        byHand(line, `${page.occurrence.id}:${index}`, stroke.outcome === "contested" ? 4 : 2),
      ),
    };
  });
}

/** A meeting as a small drawing of its own, so it can be recognised. Unfinished ones look unfinished. */
export const PageDrawing = memo(function PageDrawing({
  page,
  className,
}: {
  page: SketchPage;
  className?: string;
}) {
  const settled = page.strokes.length > 0;
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {!settled &&
        loosePaths(page).map((stroke) => (
          <path
            key={stroke.key}
            d={stroke.d}
            strokeWidth="1.1"
            opacity="0.55"
            style={{ stroke: pencilVar(stroke.colour) }}
          />
        ))}
      {settled &&
        settledPaths(page).map((stroke) => (
          <path
            key={stroke.key}
            d={stroke.d}
            strokeWidth={stroke.outcome === "agreed" ? 1.7 : 1.2}
            opacity={stroke.outcome === "dropped" ? 0.35 : stroke.outcome === "agreed" ? 0.95 : 0.8}
            strokeDasharray={stroke.outcome === "dropped" ? "7 5" : undefined}
            style={{
              stroke:
                stroke.outcome === "agreed"
                  ? "var(--ink)"
                  : stroke.outcome === "contested"
                    ? "var(--red)"
                    : stroke.outcome === "dropped"
                      ? "var(--graphite)"
                      : pencilVar(stroke.colour),
            }}
          />
        ))}
    </svg>
  );
});
