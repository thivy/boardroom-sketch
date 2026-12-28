import type { NotePin, NoteRect } from "@app/contracts";
import { createStore } from "@app/features/shared/client/create-store";

export type PhotoView = { zoom: number; cx: number; cy: number; turn: number };
type Editor = {
  pin?: string;
  photo?: string;
  tab: "Notes" | "Connections";
  mode: "move" | "pin" | "adjust" | "crop";
  hidden: boolean;
  surface?: "draw" | "photo";
  boardFocus?: { id: string };
  boardSelection?: string;
  view?: PhotoView;
  draft?: NoteRect;
  crop?: NoteRect;
  moving?: NoteRect;
};
export const editor = createStore<Editor>({
  tab: "Notes",
  mode: "move",
  hidden: false,
  surface: undefined,
  boardFocus: undefined,
  boardSelection: undefined,
  pin: undefined,
  photo: undefined,
  view: undefined,
  draft: undefined,
  crop: undefined,
  moving: undefined,
});

export const fit = { zoom: 1, cx: 0.5, cy: 0.5, turn: 0 };
export const focusRect = (p: NoteRect) => ({
  ...fit,
  zoom: Math.min(5, 0.8 / Math.max(p.w, p.h)),
  cx: p.x + p.w / 2,
  cy: p.y + p.h / 2,
});
export function selectPin(pin: NotePin, surface: "draw" | "photo" = pin.paper ? "draw" : "photo") {
  editor.set({
    surface,
    boardFocus: surface === "draw" ? { id: pin.id } : undefined,
    boardSelection: undefined,
    pin: pin.id,
    photo: pin.photoId,
    mode: "move",
    moving: undefined,
    draft: undefined,
    crop: undefined,
    hidden: false,
    view: focusRect(pin),
  });
}

export function switchSurface(surface: "draw" | "photo", pin?: NotePin) {
  if (pin?.paper) return selectPin(pin, surface);
  editor.set({
    surface,
    mode: "move",
    moving: undefined,
    draft: undefined,
    hidden: false,
    boardSelection: undefined,
  });
}

export function selectPhoto(photo: string) {
  editor.set({
    pin: "",
    photo,
    mode: "move",
    moving: undefined,
    draft: undefined,
    crop: undefined,
    view: fit,
    surface: undefined,
    boardFocus: undefined,
    boardSelection: undefined,
    hidden: false,
  });
}
