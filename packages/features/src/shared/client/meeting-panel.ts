import { createStore } from "@app/features/shared/client/create-store";

export type MeetingPanel = "pencil" | "ask" | "ideas" | "models";

const panel = createStore({
  open: undefined as MeetingPanel | undefined,
  modelsVisited: false,
  /** The wrap-up that was already answered, so the list does not come back by itself. */
  answeredAt: 0,
});

export const useMeetingPanel = panel.useStore;

export const openPanel = (open: MeetingPanel | undefined) =>
  panel.set((state) => ({
    open,
    answeredAt: Date.now(),
    modelsVisited: state.modelsVisited || open === "models",
  }));

export const togglePanel = (which: MeetingPanel) =>
  openPanel(panel.get().open === which ? undefined : which);
