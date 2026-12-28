import type { NoteRect } from "@app/contracts";
import { createStore } from "@app/features/shared/client/create-store";

type ReadState = {
  selected: string[];
  cropped: boolean;
  masks: Record<string, NoteRect[]>;
  status: Record<string, { error?: string; count?: number }>;
};

const store = createStore<ReadState>({ selected: [], cropped: false, masks: {}, status: {} });
export const useRead = store.useStore;
export const closeRead = store.reset;
export function startRead(photoId: string, cropped: boolean) {
  store.reset();
  store.set({ selected: [photoId], cropped });
}

export function togglePhoto(id: string, selected: boolean) {
  store.set((state) => ({
    selected: selected ? [...state.selected, id] : state.selected.filter((photo) => photo !== id),
  }));
}

export function cropPhoto(cropped: boolean) {
  store.set({ cropped });
}

export function changeMask(id: string, mask?: NoteRect) {
  store.set(({ masks }) => {
    const list = masks[id] ?? [];
    return { masks: { ...masks, [id]: mask ? [...list, mask] : list.slice(0, -1) } };
  });
}

export function recordRead(status: ReadState["status"]) {
  store.set((previous) => ({
    status: { ...previous.status, ...status },
    selected: previous.selected.filter((id) => status[id]?.count === undefined),
  }));
}
