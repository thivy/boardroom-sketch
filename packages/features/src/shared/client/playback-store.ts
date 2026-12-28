import { timelineOf, type Timeline } from "@app/features/shared/flow/timeline";
import { createStore } from "@app/features/shared/client/create-store";

/** `drift`: the last few minutes again, while a key is held. `play`: the whole meeting. */
export type PlaybackMode = "off" | "drift" | "play";

export const DRIFT_MS = 5 * 60_000;
const DRIFT_TAKES_MS = 15_000;

const playback = createStore(
  {
    mode: "off" as PlaybackMode,
    playing: false,
    /** The meeting's time that is being shown; it moves from line to line. */
    at: Infinity,
    /** When the part being played begins. */
    from: 0,
    /** How far along it is, from 0 to 1. */
    progress: 0,
  },
  { onUnused: () => stopPlayback() },
);

export const usePlayback = playback.useStore;

let timeline: Timeline = timelineOf([]);
let played = 0;
let rate = 1;
let frame = 0;
let last = 0;

function tick(now: number) {
  played = Math.min(timeline.length, played + (now - last) * rate);
  last = now;
  const at = timeline.timeAt(played);
  const done = played >= timeline.length;
  playback.set({
    at,
    progress: timeline.length > 0 ? played / timeline.length : 1,
    playing: !done,
  });
  frame = done ? 0 : requestAnimationFrame(tick);
}

function run() {
  cancelAnimationFrame(frame);
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

/** Plays the last five minutes in fifteen seconds, or everything there is when there is less. */
export function startDrift(starts: readonly number[]) {
  if (starts.length === 0 || playback.get().mode === "drift") return;
  const end = Math.max(...starts);
  const recent = starts.filter((time) => time >= end - DRIFT_MS);
  timeline = timelineOf(recent, 3_000);
  played = 0;
  rate = Math.max(1, timeline.length / DRIFT_TAKES_MS);
  playback.set({ mode: "drift", playing: true, from: recent[0], at: recent[0], progress: 0 });
  run();
}

/** Plays a whole meeting, timed by when things were said, in under a minute. */
export function startPlay(starts: readonly number[]) {
  if (starts.length === 0) return;
  const paused = playback.get().mode === "play" && playback.get().progress < 1;
  if (!paused) {
    timeline = timelineOf(starts, 4_000);
    played = 0;
  }
  rate = Math.max(1, timeline.length / Math.min(55_000, 14_000 + starts.length * 260));
  playback.set({
    mode: "play",
    playing: true,
    from: Math.min(...starts),
    at: timeline.timeAt(played),
    progress: timeline.length > 0 ? played / timeline.length : 1,
  });
  run();
}

export function pausePlay() {
  cancelAnimationFrame(frame);
  playback.set({ playing: false });
}

/** Jumps to a point in the meeting and stays there. */
export function seekPlay(starts: readonly number[], progress: number) {
  cancelAnimationFrame(frame);
  if (playback.get().mode !== "play") timeline = timelineOf(starts, 4_000);
  played = timeline.length * progress;
  playback.set({
    mode: "play",
    playing: false,
    from: Math.min(...starts),
    at: timeline.timeAt(played),
    progress,
  });
}

/** Back to now. */
export function stopPlayback() {
  cancelAnimationFrame(frame);
  frame = 0;
  playback.reset();
}
