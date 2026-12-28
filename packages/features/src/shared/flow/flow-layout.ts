import { OUTCOMES, type Outcome } from "@app/contracts";
import {
  FLOW_TYPES,
  type Flow,
  type FlowItem,
  type FlowSpeaker,
  type FlowStroke,
  type FlowTopic,
  type FlowType,
} from "@app/features/shared/flow/flow-model";
import type { Point } from "@app/features/shared/flow/line";

export type Gate = { y: number; height: number };
export type PlacedItem = FlowItem & Gate;
export type PlacedOutcome = {
  outcome: Outcome;
  /** The heading's line. */
  y: number;
  height: number;
  items: PlacedItem[];
  /** Items left out until somebody asks for them. */
  hidden: number;
};

export type FlowLayout = {
  width: number;
  height: number;
  /** Space between two strokes side by side. */
  gap: number;
  columns: { speakers: number; topics: number; types: number; items: number };
  speakers: (FlowSpeaker & Gate)[];
  topics: (FlowTopic & Gate)[];
  types: ({ type: FlowType } & Gate)[];
  outcomes: PlacedOutcome[];
  strokes: (FlowStroke & { stops: Point[] })[];
  /** Whether each item has room for a second line. */
  roomy: boolean;
};

export type LayoutOptions = {
  width: number;
  /** The space there is; the drawing grows past it when it has to. */
  height: number;
  /** Thinking aloud has one voice, so it needs no column for who is speaking. */
  solo?: boolean;
  /** Outcomes shown in full; the others stop after `LIMIT` items. */
  expanded?: ReadonlySet<Outcome>;
};

const BOTTOM = 28;
const HEADING = 30;
const GROUP_SPACE = 16;
const LIMIT = 14;
const BAR_LABEL = 24;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Spreads gates of different heights evenly down the page. */
function spread<T extends object>(
  gates: (T & { height: number })[],
  height: number,
  least: number,
  labelSpace = 0,
) {
  const used = gates.reduce((sum, gate) => sum + gate.height, 0);
  const free = height - labelSpace - BOTTOM - used;
  const space = gates.length > 1 ? Math.max(least, Math.min(free / (gates.length - 1), 110)) : 0;
  const total = used + space * (gates.length - 1);
  let y = labelSpace + Math.max(0, (height - labelSpace - BOTTOM - total) / 2);
  return gates.map((gate): T & Gate => {
    const placed = { ...gate, y };
    y += gate.height + space;
    return placed;
  });
}

/**
 * Places everything in the flow: where each gate stands and which lane each stroke takes through it.
 * Lanes are ordered by where a stroke comes from and goes to, so strokes cross as little as they can.
 */
export function layoutFlow(
  flow: Flow,
  { width, height: room, solo = false, expanded = new Set() }: LayoutOptions,
): FlowLayout {
  const { speakers, topics, items, strokes } = flow;
  const strokesOf = Map.groupBy(strokes, (stroke) => stroke.itemId);
  const gap = clamp(((room - BOTTOM) * 0.5) / Math.max(1, strokes.length), 2.4, 7);
  const thickness = (count: number, least: number) => Math.max(least, count * gap);

  // ---- where things landed: this column decides how tall the page is ----
  const groups = OUTCOMES.map((outcome) => {
    const all = items.filter((item) => item.outcome === outcome);
    const cut = !expanded.has(outcome) && all.length > LIMIT + 2;
    return { outcome, items: cut ? all.slice(-LIMIT) : all, hidden: cut ? all.length - LIMIT : 0 };
  }).filter((group) => group.items.length > 0);
  const rows = groups.reduce((sum, group) => sum + group.items.length + (group.hidden ? 1 : 0), 0);
  const fixed = BOTTOM + groups.length * HEADING + (groups.length - 1) * GROUP_SPACE;
  const row = clamp((room - fixed) / Math.max(1, rows), 27, 46);

  let y = 0;
  const outcomes = groups.map((group): PlacedOutcome => {
    const start = y;
    y += HEADING;
    const placed = group.items.map((item): PlacedItem => {
      const tall = Math.max(row, (strokesOf.get(item.id)?.length ?? 0) * gap + 8);
      const gate = { ...item, y, height: tall };
      y += tall;
      return gate;
    });
    if (group.hidden) y += row;
    const end = y;
    y += GROUP_SPACE;
    return { ...group, y: start, height: end - start, items: placed };
  });
  const height = Math.max(room, y - GROUP_SPACE + BOTTOM);
  // A short list sits in the middle, level with what leads to it.
  const lift = Math.max(0, (height - (y - GROUP_SPACE + BOTTOM)) / 2);
  for (const group of outcomes) {
    group.y += lift;
    for (const item of group.items) item.y += lift;
  }

  // ---- the gates before it ----
  const visible = new Map(outcomes.flatMap((group) => group.items.map((item) => [item.id, item])));
  const drawn = strokes.filter((stroke) => visible.has(stroke.itemId));
  const count = (test: (stroke: FlowStroke) => boolean) => drawn.filter(test).length;
  const seat = clamp((height - BOTTOM) / Math.max(1, speakers.length) - 26, 26, 54);

  const placedSpeakers = spread(
    speakers.map((speaker) => ({ ...speaker, height: seat })),
    height,
    18,
  );
  const placedTopics = spread(
    topics.map((topic) => ({
      ...topic,
      height: thickness(
        count((stroke) => stroke.topicId === topic.id),
        16,
      ),
    })),
    height,
    BAR_LABEL + 10,
    BAR_LABEL * 2 + 10,
  );
  const placedTypes = spread(
    FLOW_TYPES.filter((type) => items.some((item) => item.type === type)).map((type) => ({
      type,
      height: thickness(
        count((stroke) => stroke.type === type),
        16,
      ),
    })),
    height,
    BAR_LABEL + 10,
    BAR_LABEL + 7,
  );

  // ---- lanes ----
  // On a narrow page the words need their room more than the strokes do.
  const squeeze = Math.max(0, 1_000 - width);
  const columns = solo
    ? { speakers: 26, topics: width * 0.17, types: width * 0.43, items: width * 0.63 }
    : {
        speakers: Math.max(112, width * 0.1),
        topics: width * 0.31 - squeeze * 0.03,
        types: width * 0.52 - squeeze * 0.08,
        items: width * 0.68 - squeeze * 0.16,
      };
  const middle = (gate: Gate) => gate.y + gate.height / 2;
  const speakerAt = new Map(placedSpeakers.map((gate) => [gate.key, gate]));
  const topicAt = new Map(placedTopics.map((gate) => [gate.id, gate]));
  const typeAt = new Map(placedTypes.map((gate) => [gate.type as string, gate]));

  /** Gives every stroke through a gate its own lane, ordered by where it is headed. */
  function lanes(
    key: (stroke: FlowStroke) => string,
    gates: ReadonlyMap<string, Gate>,
    order: (stroke: FlowStroke) => number,
    fill: boolean,
  ) {
    const at = new Map<string, number>();
    for (const [id, through] of Map.groupBy(drawn, key)) {
      const gate = gates.get(id);
      if (!gate) continue;
      const sorted = through.toSorted((a, b) => order(a) - order(b) || a.saidAt - b.saidAt);
      const step = fill
        ? Math.min(gap * 1.6, gate.height / sorted.length)
        : Math.min(gap, gate.height / sorted.length);
      const start = middle(gate) - ((sorted.length - 1) * step) / 2;
      sorted.forEach((stroke, index) => at.set(stroke.id, start + index * step));
    }
    return at;
  }

  const itemY = (stroke: FlowStroke) => middle(visible.get(stroke.itemId)!);
  const typeY = (stroke: FlowStroke) => middle(typeAt.get(stroke.type)!);
  const topicY = (stroke: FlowStroke) => middle(topicAt.get(stroke.topicId)!);
  const speakerY = (stroke: FlowStroke) =>
    middle(speakerAt.get(stroke.speaker) ?? { y: height / 2, height: 0 });
  const atSpeaker = lanes((stroke) => stroke.speaker, speakerAt, topicY, true);
  const atTopic = lanes(
    (stroke) => stroke.topicId,
    topicAt,
    (s) => typeY(s) + speakerY(s) * 0.2,
    false,
  );
  const atType = lanes(
    (stroke) => stroke.type,
    typeAt,
    (s) => itemY(s) + topicY(s) * 0.05,
    false,
  );
  const atItem = lanes((stroke) => stroke.itemId, visible, topicY, false);

  return {
    width,
    height,
    gap,
    columns,
    speakers: placedSpeakers,
    topics: placedTopics,
    types: placedTypes,
    outcomes,
    roomy: row >= 38,
    strokes: drawn.map((stroke) => ({
      ...stroke,
      stops: [
        {
          x: columns.speakers,
          y: solo
            ? height / 2 + (topicY(stroke) - height / 2) * 0.25
            : (atSpeaker.get(stroke.id) ?? height / 2),
        },
        { x: columns.topics, y: atTopic.get(stroke.id)! },
        { x: columns.types, y: atType.get(stroke.id)! },
        { x: columns.items, y: atItem.get(stroke.id)! },
      ],
    })),
  };
}
