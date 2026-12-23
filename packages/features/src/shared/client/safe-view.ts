import { createStore } from "./create-store";

/**
 * A view that is safe to put on a shared screen. Anything marked `data-private` disappears: other
 * meetings, the transcript, chats and what an earlier meeting decided.
 */
const view = createStore({ safe: false }, { onUnused: () => {} });

export const useSafeView = () => view.useStore((state) => state.safe);

export function setSafeView(safe: boolean) {
  document.documentElement.toggleAttribute("data-safe", safe);
  view.set({ safe });
}
