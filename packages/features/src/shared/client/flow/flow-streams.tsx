import { LinePath } from "@visx/shape";
import type { FlowLayout } from "@app/features/shared/flow/flow-layout";
import type { LooseLine } from "@app/features/shared/flow/flow-model";
import {
  dawdle,
  SAMPLES,
  streamThrough,
  type Line,
  type Point,
} from "@app/features/shared/flow/line";
import { pencilOf, type Palette } from "@app/features/shared/flow/palette";

function points(line: Line): Point[] {
  return Array.from({ length: SAMPLES }, (_, index) => ({
    x: line[index * 2],
    y: line[index * 2 + 1],
  }));
}

export function FlowStreams({
  layout,
  loose,
  lit,
  palette,
  solo,
}: {
  layout: FlowLayout;
  loose: readonly LooseLine[];
  lit?: ReadonlySet<string>;
  palette: Palette;
  solo?: boolean;
}) {
  const { columns } = layout;
  const gates = [
    ...(solo
      ? []
      : layout.speakers.map((item) => ({
          ...item,
          x: columns.speakers,
          key: `speaker-${item.key}`,
        }))),
    ...layout.topics.map((item) => ({ ...item, x: columns.topics, key: `topic-${item.id}` })),
    ...layout.types.map((item) => ({ ...item, x: columns.types, key: `type-${item.type}` })),
  ];
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      width={layout.width}
      height={layout.height}
    >
      {layout.strokes.map((stroke) => (
        <LinePath
          key={stroke.id}
          data={points(streamThrough(stroke.stops))}
          x={(point) => point.x}
          y={(point) => point.y}
          fill="none"
          stroke={
            stroke.outcome === "contested"
              ? palette.red
              : stroke.outcome === "agreed"
                ? palette.ink
                : stroke.outcome === "dropped"
                  ? palette.graphite
                  : pencilOf(palette, stroke.colour)
          }
          strokeWidth={2.2}
          strokeDasharray={stroke.outcome === "dropped" ? "1 7" : "2 4"}
          strokeLinecap="round"
          opacity={lit && !lit.has(stroke.id) ? 0.1 : 0.8}
        />
      ))}
      {loose
        .filter((line) => !line.passedOver)
        .map((line) => {
          const seat = layout.speakers.find((speaker) => speaker.key === line.speaker);
          const from = {
            x: columns.speakers,
            y: seat ? seat.y + seat.height / 2 : layout.height / 2,
          };
          const room = columns.topics - columns.speakers;
          const reach = Math.min(room * 0.72, Math.max(34, 26 + line.words * 7));
          return (
            <LinePath
              key={line.line}
              data={points(dawdle(from, reach, Math.max(30, Math.min(84, room * 0.28)), line.line))}
              x={(point) => point.x}
              y={(point) => point.y}
              fill="none"
              stroke={pencilOf(palette, line.colour)}
              strokeWidth={2}
              strokeDasharray="2 4"
              strokeLinecap="round"
              opacity={lit && !lit.has(line.line) ? 0.1 : 0.7}
            />
          );
        })}
      {gates.map((gate) => (
        <line
          key={gate.key}
          x1={gate.x}
          x2={gate.x}
          y1={gate.y}
          y2={gate.y + gate.height}
          stroke="var(--pencil-4)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
