import type { Outcome } from "@app/contracts";
import type { FlowLayout } from "../../flow/flow-layout";
import { clamp, settle, swing } from "../../flow/hand";
import {
  SAMPLES,
  between,
  byHand,
  dawdle,
  streamThrough,
  type Line,
  type Point,
} from "../../flow/line";
import { pencilOf, type Palette } from "../../flow/palette";
import { bead, ink, pencil, rubbed, scratches } from "./marks";

/** A line somebody is saying, or has said, that the app has not understood yet. */
export type LooseLine = {
  /** The `captionKey` of the line. */
  line: string;
  speaker: string;
  colour: number;
  words: number;
  /** Still being said: the pencil keeps moving. */
  saying: boolean;
  /** Read and found to hold nothing: it fades without settling. */
  passedOver: boolean;
};

export type SceneInput = {
  layout: FlowLayout;
  loose: readonly LooseLine[];
  /** Skip the drawing-in, for a page that is opened rather than watched. */
  quick?: boolean;
};

type Drawn = {
  id: string;
  /** The transcript line it stands for. */
  line: string;
  itemId?: string;
  isDecision: boolean;
  colour: number;
  outcome: Outcome | "loose";
  before?: Outcome | "loose";
  wasInk: boolean;
  shape: Line;
  from: Line;
  to: Line;
  movedAt: number;
  moveFor: number;
  drawnAt: number;
  drawFor: number;
  changedAt: number;
  saying: boolean;
  leavingAt?: number;
  leaveFor: number;
};

const MOVE_MS = 700;
const TAUT_MS = 950;
const DRAW_MS = 900;
const RHYTHM_MS = 105;
const INK_MS = 1_250;
const CHANGE_MS = 650;
const HUSH_MS = 950;

const sameShape = (a: Line, b: Line) => {
  for (let index = 0; index < a.length; index += 7)
    if (Math.abs(a[index] - b[index]) > 0.6) return false;
  return true;
};

/**
 * Draws the flow. The page tells it how things stand; it works out what changed since and moves there:
 * loose lines are pulled taut, new ones are drawn one after another, and a decision's strokes turn to
 * ink while everything else goes quiet.
 */
export function createFlowScene(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d")!;
  const stable = document.createElement("canvas");
  const stableContext = stable.getContext("2d")!;
  const strokes = new Map<string, Drawn>();
  let palette: Palette | undefined;
  let layout: FlowLayout | undefined;
  let lit: ReadonlySet<string> | undefined;
  let hushUntil = 0;
  let still = false;
  let frame = 0;
  let stableKey = "";
  let scale = 1;
  let queueEnd = 0;

  // ---- what each stroke should look like ----

  const seatOf = (speaker: string): Point => {
    const seat = layout?.speakers.find((item) => item.key === speaker);
    const x = layout?.columns.speakers ?? 0;
    return { x, y: seat ? seat.y + seat.height / 2 : (layout?.height ?? 0) / 2 };
  };

  function looseShape(line: LooseLine): Line {
    const seat = seatOf(line.speaker);
    const room = layout!.columns.topics - layout!.columns.speakers;
    const reach = clamp(26 + line.words * 7, 34, room * 0.72);
    return dawdle(seat, reach, clamp(room * 0.28, 30, 84), line.line);
  }

  function sync({ layout: next, loose, quick = false }: SceneInput) {
    const now = performance.now();
    const first = layout === undefined;
    layout = next;
    resize();
    const seen = new Set<string>();
    let order = 0;
    // A burst lands in a quick rhythm, after whatever is still being drawn.
    const start = Math.max(now, queueEnd);

    for (const stroke of next.strokes) {
      seen.add(stroke.id);
      const wobble = stroke.outcome === "contested" ? 3.6 : 2.1;
      const to = byHand(streamThrough(stroke.stops), stroke.id, wobble);
      const known = strokes.get(stroke.id);
      if (known) {
        if (!sameShape(known.to, to)) {
          known.from = known.shape.slice();
          known.to = to;
          known.movedAt = now;
          known.moveFor = still ? 0 : MOVE_MS;
        }
        if (known.outcome !== stroke.outcome) {
          known.before = known.outcome;
          known.outcome = stroke.outcome;
          known.changedAt = still ? 0 : now;
          if (stroke.outcome === "agreed" && stroke.type === "decision" && !still && !first) {
            hushUntil = now + HUSH_MS;
          }
        }
        known.leavingAt = undefined;
        continue;
      }

      const slack = strokes.get(`loose|${stroke.line}`);
      const item = next.outcomes
        .flatMap((group) => group.items)
        .find((candidate) => candidate.id === stroke.itemId);
      const arriving = {
        id: stroke.id,
        line: stroke.line,
        itemId: stroke.itemId,
        isDecision: stroke.type === "decision",
        colour: stroke.colour,
        outcome: stroke.outcome,
        wasInk: item?.wasInk ?? false,
        saying: false,
        leaveFor: 400,
      };
      if (slack && !still) {
        // The loose line itself finds where it belongs.
        strokes.set(stroke.id, {
          ...arriving,
          before: "loose",
          shape: slack.shape.slice(),
          from: slack.shape.slice(),
          to,
          movedAt: now,
          moveFor: TAUT_MS,
          drawnAt: 0,
          drawFor: 0,
          changedAt: now + TAUT_MS * 0.6,
        });
        slack.leavingAt = now;
        slack.leaveFor = 120;
      } else {
        const delay = still || quick ? (quick ? order * 14 : 0) : order * RHYTHM_MS;
        order++;
        strokes.set(stroke.id, {
          ...arriving,
          shape: to.slice(),
          from: to,
          to,
          movedAt: 0,
          moveFor: 0,
          drawnAt: still ? 0 : start + delay,
          drawFor: still ? 0 : quick ? 620 : DRAW_MS,
          changedAt: 0,
        });
        if (!still && !quick) queueEnd = start + delay + RHYTHM_MS;
      }
    }

    for (const line of loose) {
      const id = `loose|${line.line}`;
      const known = strokes.get(id);
      if (line.passedOver && !known) continue;
      seen.add(id);
      if (known?.leavingAt !== undefined) continue;
      const to = looseShape(line);
      if (!known) {
        strokes.set(id, {
          id,
          line: line.line,
          isDecision: false,
          colour: line.colour,
          outcome: "loose",
          wasInk: false,
          shape: to.slice(),
          from: to,
          to,
          movedAt: 0,
          moveFor: 0,
          drawnAt: still ? 0 : now,
          drawFor: still ? 0 : 700,
          changedAt: 0,
          saying: line.saying,
          leaveFor: 2_600,
        });
        continue;
      }
      known.saying = line.saying;
      known.colour = line.colour;
      if (!sameShape(known.to, to)) {
        known.from = known.shape.slice();
        known.to = to;
        known.movedAt = now;
        known.moveFor = still ? 0 : 420;
      }
      if (line.passedOver) known.leavingAt = now;
    }

    for (const stroke of strokes.values()) {
      if (seen.has(stroke.id) || stroke.leavingAt !== undefined) continue;
      stroke.leavingAt = now;
      if (still) stroke.leaveFor = 0;
    }
    stableKey = "";
    wake();
  }

  // ---- drawing ----

  const alphaOf = (stroke: Drawn, now: number) => {
    let alpha = 1;
    if (stroke.leavingAt !== undefined) {
      alpha *=
        stroke.leaveFor > 0 ? 1 - clamp((now - stroke.leavingAt) / stroke.leaveFor, 0, 1) : 0;
    }
    if (lit) alpha *= lit.has(stroke.id) || lit.has(stroke.line) ? 1 : 0.1;
    if (now < hushUntil && !(stroke.isDecision && stroke.outcome === "agreed")) alpha *= 0.22;
    return alpha;
  };

  const isMoving = (stroke: Drawn, now: number) =>
    stroke.saying ||
    stroke.leavingAt !== undefined ||
    now < stroke.movedAt + stroke.moveFor ||
    now < stroke.drawnAt + stroke.drawFor ||
    (stroke.changedAt > 0 && now < stroke.changedAt + INK_MS + 200);

  function look(
    on: CanvasRenderingContext2D,
    stroke: Drawn,
    as: Outcome | "loose",
    alpha: number,
    to: number,
  ) {
    const { shape, id } = stroke;
    const own = pencilOf(palette!, stroke.colour);
    const width = clamp(layout!.gap * 0.42, 1.25, 2.3);
    switch (as) {
      case "loose":
        pencil(on, shape, { color: own, width: width * 0.95, alpha: alpha * 0.9, to, loose: true });
        break;
      case "open":
        pencil(on, shape, { color: own, width, alpha, to });
        break;
      case "contested":
        pencil(on, shape, { color: palette!.red, width, alpha, to });
        break;
      case "agreed":
        ink(on, shape, { color: palette!.ink, width: width * 1.12, alpha, to, key: id });
        break;
      case "dropped":
        rubbed(on, shape, {
          color: stroke.wasInk ? palette!.ink : palette!.graphite,
          width,
          alpha: alpha * to,
          key: id,
        });
        break;
    }
  }

  function draw(on: CanvasRenderingContext2D, stroke: Drawn, now: number) {
    const alpha = alphaOf(stroke, now);
    if (alpha <= 0.01) return;
    const moved = stroke.moveFor > 0 ? clamp((now - stroke.movedAt) / stroke.moveFor, 0, 1) : 1;
    between(stroke.from, stroke.to, swing(moved), stroke.shape);
    if (stroke.saying) sway(stroke, now);
    const to =
      stroke.drawFor > 0 ? settle(clamp((now - stroke.drawnAt) / stroke.drawFor, 0, 1)) : 1;
    if (to <= 0) return;

    const changing = stroke.changedAt > 0 && stroke.before !== undefined;
    if (!changing) {
      look(on, stroke, stroke.outcome, alpha, to);
      return;
    }
    const lasts = stroke.outcome === "agreed" ? INK_MS : CHANGE_MS;
    const changed = clamp((now - stroke.changedAt) / lasts, 0, 1);
    if (stroke.outcome === "agreed") {
      // Ink runs along the pencil, which stays under it until it is covered.
      const run = swing(changed);
      if (changed < 1) look(on, stroke, stroke.before!, alpha * (1 - changed * 0.6), to);
      if (run > 0) look(on, stroke, "agreed", alpha, run);
      if (changed > 0 && changed < 1) bead(on, stroke.shape, run, palette!.ink, 3);
    } else {
      if (changed < 1) look(on, stroke, stroke.before!, alpha * (1 - changed), to);
      look(on, stroke, stroke.outcome, alpha * changed, to);
    }
  }

  /** The pencil never rests while somebody is speaking. */
  function sway(stroke: Drawn, now: number) {
    for (let index = 1; index < SAMPLES; index++) {
      const t = index / (SAMPLES - 1);
      stroke.shape[index * 2 + 1] += Math.sin(now / 210 + t * 9) * 3.4 * t;
      stroke.shape[index * 2] += Math.cos(now / 260 + t * 7) * 2.2 * t;
    }
  }

  function drawGates(on: CanvasRenderingContext2D) {
    const { columns, speakers, topics, types } = layout!;
    const gate = (x: number, y: number, height: number, key: string) => {
      const line = byHand(
        streamThrough([
          { x, y: y - 3 },
          { x: x + 0.01, y: y + height + 3 },
        ]),
        key,
        0.8,
      );
      ink(on, line, { color: palette!.ink, width: 5.4, key });
    };
    // One voice needs no column of its own, only a place to set off from.
    if (speakers.length > 0 && columns.speakers > 40) {
      for (const item of speakers) gate(columns.speakers, item.y, item.height, item.key);
    }
    for (const item of topics) gate(columns.topics, item.y, item.height, item.id);
    for (const item of types) gate(columns.types, item.y, item.height, item.type);
  }

  function drawScratches(on: CanvasRenderingContext2D, now: number) {
    for (const group of layout!.outcomes) {
      if (group.outcome !== "contested") continue;
      for (const item of group.items) {
        const own = [...strokes.values()].filter((stroke) => stroke.itemId === item.id);
        const recent = Math.max(0, ...own.map((stroke) => stroke.changedAt));
        const amount = recent > 0 ? clamp((now - recent) / CHANGE_MS, 0, 1) : 1;
        const dimmed = lit && !own.some((stroke) => lit!.has(stroke.id));
        scratches(
          on,
          {
            x: layout!.columns.items - 44,
            y: item.y + item.height / 2,
            width: 38,
            height: clamp(item.height * 0.55, 14, 24),
          },
          {
            color: palette!.red,
            width: 1.7,
            amount,
            alpha: (dimmed ? 0.12 : 1) * (now < hushUntil ? 0.25 : 1),
            key: item.id,
          },
        );
      }
    }
  }

  function render(now: number) {
    frame = 0;
    if (!layout || !palette || !canvas.isConnected) return;
    for (const [id, stroke] of strokes) {
      if (stroke.leavingAt !== undefined && now >= stroke.leavingAt + stroke.leaveFor) {
        strokes.delete(id);
        stableKey = "";
      }
    }
    const moving: Drawn[] = [];
    const resting: Drawn[] = [];
    for (const stroke of strokes.values()) (isMoving(stroke, now) ? moving : resting).push(stroke);
    const hushed = now < hushUntil;

    // Strokes that are not moving are drawn once and reused, so a long meeting stays smooth.
    const key = `${resting.map((stroke) => stroke.id).join()}|${hushed}|${lit ? [...lit].join() : ""}`;
    if (key !== stableKey) {
      stableKey = key;
      stableContext.setTransform(scale, 0, 0, scale, 0, 0);
      stableContext.clearRect(0, 0, layout.width, layout.height);
      // Pencil first and ink last: what was agreed lies on top.
      const depth = { dropped: 0, loose: 1, open: 2, contested: 3, agreed: 4 };
      for (const stroke of resting.sort((a, b) => depth[a.outcome] - depth[b.outcome])) {
        draw(stableContext, stroke, now);
      }
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(stable, 0, 0);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    for (const stroke of moving) draw(context, stroke, now);
    drawGates(context);
    drawScratches(context, now);

    if (moving.length > 0 || hushed) wake();
  }

  function wake() {
    if (frame === 0) frame = requestAnimationFrame(render);
  }

  function resize() {
    if (!layout) return;
    scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(layout.width * scale);
    const height = Math.round(layout.height * scale);
    if (canvas.width === width && canvas.height === height) return;
    for (const sheet of [canvas, stable]) {
      sheet.width = width;
      sheet.height = height;
    }
    stableKey = "";
  }

  return {
    sync,

    setPalette(next: Palette) {
      if (palette === next) return;
      palette = next;
      stableKey = "";
      wake();
    },

    /** Lights the strokes given, by their id or their transcript line, and dims the rest. */
    light(ids: ReadonlySet<string> | undefined) {
      if (lit === ids) return;
      lit = ids;
      wake();
    },

    setStill(value: boolean) {
      still = value;
    },

    destroy() {
      cancelAnimationFrame(frame);
      strokes.clear();
    },
  };
}

export type FlowScene = ReturnType<typeof createFlowScene>;
