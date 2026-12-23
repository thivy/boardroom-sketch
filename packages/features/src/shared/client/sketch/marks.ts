import { hash, seeded, wander } from "../../flow/hand";
import { SAMPLES, type Line } from "../../flow/line";

type Context = CanvasRenderingContext2D;

const GRAIN = 160;
const patterns = new Map<string, CanvasPattern>();

/** Graphite only catches on the high parts of the paper, so a pencil line is full of tiny holes. */
function graphite(context: Context, color: string): CanvasPattern | string {
  const known = patterns.get(color);
  if (known) return known;
  const canvas = document.createElement("canvas");
  canvas.width = GRAIN;
  canvas.height = GRAIN;
  const paper = canvas.getContext("2d");
  if (!paper) return color;
  paper.fillStyle = color;
  paper.fillRect(0, 0, GRAIN, GRAIN);
  const image = paper.getImageData(0, 0, GRAIN, GRAIN);
  const random = seeded(7);
  for (let index = 3; index < image.data.length; index += 4) {
    const tooth = random();
    image.data[index] = tooth < 0.3 ? 40 + tooth * 160 : 150 + tooth * 105;
  }
  paper.putImageData(image, 0, 0);
  const pattern = context.createPattern(canvas, "repeat");
  if (!pattern) return color;
  if (patterns.size > 40) patterns.clear();
  patterns.set(color, pattern);
  return pattern;
}

function trace(context: Context, line: Line, from: number, to: number, dx = 0, dy = 0) {
  const first = Math.floor(from * (SAMPLES - 1));
  const last = Math.max(first + 1, Math.ceil(to * (SAMPLES - 1)));
  context.beginPath();
  context.moveTo(line[first * 2] + dx, line[first * 2 + 1] + dy);
  for (let index = first + 1; index < last; index++) {
    const x = line[index * 2] + dx;
    const y = line[index * 2 + 1] + dy;
    const nextX = line[Math.min(SAMPLES - 1, index + 1) * 2] + dx;
    const nextY = line[Math.min(SAMPLES - 1, index + 1) * 2 + 1] + dy;
    context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  }
  // The very end is cut to length, so a line grows smoothly and not a sample at a time.
  const end = to * (SAMPLES - 1);
  const whole = Math.min(SAMPLES - 2, Math.floor(end));
  const part = end - whole;
  context.lineTo(
    line[whole * 2] + (line[whole * 2 + 2] - line[whole * 2]) * part + dx,
    line[whole * 2 + 1] + (line[whole * 2 + 3] - line[whole * 2 + 1]) * part + dy,
  );
}

export type Mark = {
  color: string;
  width: number;
  alpha?: number;
  /** The part of the line that has been drawn, from 0 to 1. */
  from?: number;
  to?: number;
};

/** Firm or loose, a pencil goes over its line more than once and never lands in the same place. */
export function pencil(context: Context, line: Line, mark: Mark & { loose?: boolean }) {
  const { color, width, alpha = 1, from = 0, to = 1, loose = false } = mark;
  if (to <= from || alpha <= 0.01) return;
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = graphite(context, color);
  context.globalAlpha = alpha * (loose ? 0.5 : 0.85);
  context.lineWidth = width;
  trace(context, line, from, to);
  context.stroke();
  context.globalAlpha = alpha * (loose ? 0.38 : 0.5);
  context.lineWidth = width * 0.6;
  trace(context, line, from, to, width * 0.35, width * (loose ? 0.9 : 0.4));
  context.stroke();
  context.restore();
}

/** Ink is one confident line: solid, swelling and thinning with the speed of the hand. */
export function ink(context: Context, line: Line, mark: Mark & { key: string; glow?: string }) {
  const { color, width, alpha = 1, from = 0, to = 1, key, glow } = mark;
  if (to <= from || alpha <= 0.01) return;
  const pressure = wander(hash(key));
  const last = to * (SAMPLES - 1);
  const start = from * (SAMPLES - 1);
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let step = Math.floor(start); step <= Math.ceil(last); step++) {
    const at = Math.min(last, Math.max(start, step));
    const index = Math.min(SAMPLES - 2, Math.floor(at));
    const part = at - index;
    const x = line[index * 2] + (line[index * 2 + 2] - line[index * 2]) * part;
    const y = line[index * 2 + 1] + (line[index * 2 + 3] - line[index * 2 + 1]) * part;
    const dx = line[index * 2 + 2] - line[index * 2];
    const dy = line[index * 2 + 3] - line[index * 2 + 1];
    const length = Math.hypot(dx, dy) || 1;
    const t = at / (SAMPLES - 1);
    const taper = Math.min(1, 0.45 + (last - at) * 0.35);
    const half = (width / 2) * (0.78 + pressure(t * 7) * 0.3) * taper;
    left.push([x - (dy / length) * half, y + (dx / length) * half]);
    right.push([x + (dy / length) * half, y - (dx / length) * half]);
  }
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = color;
  if (glow) {
    context.shadowColor = glow;
    context.shadowBlur = width * 3;
  }
  context.beginPath();
  context.moveTo(...left[0]);
  for (const point of left) context.lineTo(...point);
  for (const point of right.reverse()) context.lineTo(...point);
  context.closePath();
  context.fill();
  context.restore();
}

/** The wet end of a line that is being inked: a bead that runs ahead of it. */
export function bead(context: Context, line: Line, at: number, color: string, size: number) {
  const index = Math.min(SAMPLES - 1, Math.round(at * (SAMPLES - 1)));
  context.save();
  context.fillStyle = color;
  context.beginPath();
  context.arc(line[index * 2], line[index * 2 + 1], size, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** What is left after rubbing out: broken, pale, and smudged sideways. */
export function rubbed(context: Context, line: Line, mark: Mark & { key: string }) {
  const { color, width, alpha = 1, key } = mark;
  if (alpha <= 0.01) return;
  const random = seeded(hash(key));
  context.save();
  context.lineCap = "round";
  context.strokeStyle = graphite(context, color);
  context.lineWidth = width * 2.6;
  context.globalAlpha = alpha * 0.1;
  trace(context, line, 0, 1);
  context.stroke();
  context.lineWidth = width * 0.8;
  context.globalAlpha = alpha * 0.42;
  let at = 0;
  while (at < 1) {
    const run = 0.03 + random() * 0.09;
    trace(context, line, at, Math.min(1, at + run));
    context.stroke();
    at += run + 0.02 + random() * 0.05;
  }
  context.restore();
}

/** Two hands going over each other: short hard strokes, back and forth across a place. */
export function scratches(
  context: Context,
  at: { x: number; y: number; width: number; height: number },
  mark: { color: string; width: number; alpha?: number; amount?: number; key: string },
) {
  const { color, width, alpha = 1, amount = 1, key } = mark;
  if (amount <= 0 || alpha <= 0.01) return;
  const random = seeded(hash(key));
  const passes = 7;
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = graphite(context, color);
  context.lineWidth = width;
  context.globalAlpha = alpha * 0.9;
  for (const slope of [1, -1]) {
    context.beginPath();
    for (let pass = 0; pass <= passes * amount; pass++) {
      const t = pass / passes;
      const jitter = () => (random() - 0.5) * at.height * 0.22;
      const x = at.x + at.width * t + (random() - 0.5) * 4;
      const high = pass % 2 === 0 ? -slope : slope;
      const y = at.y + (high * at.height) / 2 + jitter();
      if (pass === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  }
  context.restore();
}
