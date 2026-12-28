import type { BoardCard, NoteChanges } from "@app/contracts";
import { createStore } from "@app/features/shared/client/create-store";

interface WorkshopState {
  mode: "compare" | "board" | "rehearse" | null;
  before: string;
  after: string;
  change: string;
  fullView: boolean;
  split: number;
  selected: string;
  drag: BoardCard | null;
  draft: { id: string; text: string } | null;
  addition: string;
  scenario: string;
  working: boolean;
  path: string[];
  question: string | null;
  pending: symbol | null;
  status: string;
}

const initialState: WorkshopState = {
  mode: null,
  before: "",
  after: "",
  change: "",
  fullView: false,
  split: 50,
  selected: "",
  drag: null,
  draft: null,
  addition: "",
  scenario: "",
  working: false,
  path: [],
  question: null,
  pending: null,
  status: "",
};

const store = createStore(initialState);
export const useWorkshop = store.useStore;
export const updateWorkshop = store.set;

export function chooseStep(id: string) {
  store.set({ path: [id], question: null, status: "" });
}

export async function persist(
  save: (changes: NoteChanges) => Promise<void>,
  changes: NoteChanges,
  done: Partial<WorkshopState> = {},
) {
  if (store.get().pending) return;
  const pending = Symbol();
  store.set({ pending, status: "" });
  try {
    await save(changes);
    if (store.get().pending === pending) store.set({ ...done, pending: null });
  } catch (error) {
    if (store.get().pending === pending)
      store.set({
        pending: null,
        drag: null,
        status: error instanceof Error ? error.message : "Could not save. Please try again.",
      });
  }
}
