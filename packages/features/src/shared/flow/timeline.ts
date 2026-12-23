/**
 * Real time with the long silences squeezed out, for playing back what was said. Every moment keeps its
 * order, and no gap between two lines is longer than `maxGap`.
 */
export function timelineOf(starts: readonly number[], maxGap = 4_000) {
  const times = [...starts].sort((a, b) => a - b);
  const at: number[] = [];
  let length = 0;
  times.forEach((time, index) => {
    if (index > 0) length += Math.min(maxGap, time - times[index - 1]);
    at.push(length);
  });
  return {
    /** How long it takes to play at normal speed. */
    length,
    /** The last moment something was said by a point in the playback. */
    timeAt(played: number): number {
      let found = times[0] ?? 0;
      for (let index = 0; index < at.length && at[index] <= played; index++) found = times[index];
      return found;
    },
    /** Where a moment falls in the playback. */
    positionOf(time: number): number {
      let found = 0;
      for (let index = 0; index < times.length && times[index] <= time; index++) found = at[index];
      return found;
    },
  };
}

export type Timeline = ReturnType<typeof timelineOf>;
