/** A small repeatable random generator: the same seed always draws the same wobble. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number for any text, so a stroke keeps its own hand for as long as it exists. */
export function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  }
  return value >>> 0;
}

/** Smooth wandering between -1 and 1 along one dimension. */
export function wander(seed: number) {
  const random = seeded(seed);
  const values = Array.from({ length: 256 }, () => random() * 2 - 1);
  return (at: number) => {
    const whole = Math.floor(at);
    const part = at - whole;
    const eased = part * part * (3 - 2 * part);
    const a = values[whole & 255];
    const b = values[(whole + 1) & 255];
    return a + (b - a) * eased;
  };
}

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

export const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

/** Quick to start and gentle to stop, like a hand finishing a line. */
export const settle = (t: number) => 1 - (1 - t) ** 3;
export const swing = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
