import { useMemo, useSyncExternalStore } from "react";

type Size = { width: number; height: number };
const UNKNOWN: Size = { width: 0, height: 0 };

function createSizeStore() {
  let size = UNKNOWN;
  const listeners = new Set<() => void>();
  let observer: ResizeObserver | undefined;
  let frame = 0;
  return {
    /** Hand this to an element's `ref`. */
    measure(element: HTMLElement | null) {
      observer?.disconnect();
      observer = undefined;
      if (!element) return;
      observer = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        const next = { width: Math.round(width), height: Math.round(height) };
        if (next.width === size.width && next.height === size.height) return;
        size = next;
        // Drawing again from inside the observer can change the size it is reporting.
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          for (const listener of listeners) listener();
        });
      });
      observer.observe(element);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => size,
  };
}

/** The size of an element, kept up to date; zero until it has been measured. */
export function useSize() {
  const store = useMemo(() => createSizeStore(), []);
  const size = useSyncExternalStore(store.subscribe, store.get, () => UNKNOWN);
  return { measure: store.measure, ...size };
}
