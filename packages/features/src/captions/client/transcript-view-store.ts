import { createStore } from "@app/features/shared/client/create-store";

const view = createStore({
  /** Whether the view stays with the newest line. Scrolling back to reread stops it. */
  following: true,
  /** Lines that arrived since. */
  unseen: 0,
});

export const useTranscriptView = view.useStore;

let known = 0;
let leftAt = 0;

/** Told how many lines there are on every render; it only counts them, so it changes nothing while following. */
export function noteLines(count: number) {
  known = count;
  if (view.get().following || count - leftAt === view.get().unseen) return;
  queueMicrotask(() => {
    if (!view.get().following) view.set({ unseen: Math.max(0, known - leftAt) });
  });
}

export function lookAround() {
  if (!view.get().following) return;
  leftAt = known;
  view.set({ following: false, unseen: 0 });
}

export const followNewest = () => {
  if (!view.get().following) view.set({ following: true, unseen: 0 });
};
