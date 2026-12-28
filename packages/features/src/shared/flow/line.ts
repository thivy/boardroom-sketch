import { hash, wander } from "@app/features/shared/flow/hand";

/** Every line has this many points, so any line can be pulled into the shape of any other. */
export const SAMPLES = 72;

export type Point = { x: number; y: number };
/** x and y in turn. */
export type Line = Float32Array;

const bezier = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/** A line that leaves and enters every stop level, the way a stream runs between gates. */
export function streamThrough(stops: readonly Point[]): Line {
  const line = new Float32Array(SAMPLES * 2);
  const spans = stops.length - 1;
  for (let index = 0; index < SAMPLES; index++) {
    const along = (index / (SAMPLES - 1)) * spans;
    const span = Math.min(spans - 1, Math.floor(along));
    const t = along - span;
    const from = stops[span];
    const to = stops[span + 1];
    const bend = (to.x - from.x) * 0.5;
    line[index * 2] = bezier(from.x, from.x + bend, to.x - bend, to.x, t);
    line[index * 2 + 1] = bezier(from.y, from.y, to.y, to.y, t);
  }
  return line;
}

/** A loose line that has not found where it belongs: it sets off, loops and dawdles. */
export function dawdle(from: Point, reach: number, room: number, key: string): Line {
  const seed = hash(key);
  const up = wander(seed);
  const back = wander(seed ^ 0x9e3779b9);
  const loops = 1.4 + (seed % 100) / 60;
  const line = new Float32Array(SAMPLES * 2);
  for (let index = 0; index < SAMPLES; index++) {
    const t = index / (SAMPLES - 1);
    const turn = t * loops * Math.PI * 2 + (seed % 7);
    const swell = Math.sin(t * Math.PI) ** 0.6;
    line[index * 2] = from.x + reach * t + Math.sin(turn) * reach * 0.13 * swell + back(t * 5) * 5;
    line[index * 2 + 1] =
      from.y + Math.cos(turn) * room * 0.3 * swell + up(t * 4) * room * 0.55 * t;
  }
  // It leaves from exactly where the person is.
  const dx = from.x - line[0];
  const dy = from.y - line[1];
  for (let index = 0; index < SAMPLES; index++) {
    const fade = 1 - index / (SAMPLES - 1);
    line[index * 2] += dx * fade;
    line[index * 2 + 1] += dy * fade;
  }
  return line;
}

/** The same line as a hand would draw it: never quite straight, and never the same twice. */
export function byHand(line: Line, key: string, amount: number): Line {
  const drift = wander(hash(key));
  const drawn = new Float32Array(line.length);
  for (let index = 0; index < SAMPLES; index++) {
    const before = Math.max(0, index - 1) * 2;
    const after = Math.min(SAMPLES - 1, index + 1) * 2;
    const dx = line[after] - line[before];
    const dy = line[after + 1] - line[before + 1];
    const length = Math.hypot(dx, dy) || 1;
    const t = index / (SAMPLES - 1);
    // The ends stay put, so lines still meet the things they join.
    const hold = Math.min(1, t * 8, (1 - t) * 8);
    const off = (drift(t * 9) * 0.75 + drift(40 + t * 27) * 0.25) * amount * hold;
    drawn[index * 2] = line[index * 2] - (dy / length) * off;
    drawn[index * 2 + 1] = line[index * 2 + 1] + (dx / length) * off;
  }
  return drawn;
}

export function between(from: Line, to: Line, amount: number, into?: Line): Line {
  const line = into ?? new Float32Array(from.length);
  for (let index = 0; index < from.length; index++) {
    line[index] = from[index] + (to[index] - from[index]) * amount;
  }
  return line;
}

export const pointAt = (line: Line, amount: number): Point => {
  const at = Math.min(1, Math.max(0, amount)) * (SAMPLES - 1);
  const index = Math.min(SAMPLES - 2, Math.floor(at));
  const part = at - index;
  return {
    x: line[index * 2] + (line[index * 2 + 2] - line[index * 2]) * part,
    y: line[index * 2 + 1] + (line[index * 2 + 3] - line[index * 2 + 1]) * part,
  };
};
