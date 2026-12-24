import type { NoteRect } from "@app/contracts";
import { createStore } from "../../shared/client/create-store";
import { setSafeView } from "../../shared/client/safe-view";

type View = { zoom: number; cx: number; cy: number; turn: number };
type Editor = {
  pin?: string;
  photo?: string;
  tab: "Notes" | "Connections" | "Review" | "Prototype";
  workshop: boolean;
  mode: "move" | "pin" | "adjust" | "crop";
  hidden: boolean;
  original: boolean;
  view?: View;
  draft?: NoteRect;
  crop?: NoteRect;
  moving?: NoteRect;
};
export const editor = createStore<Editor>(
  {
    tab: "Notes",
    mode: "move",
    hidden: false,
    original: false,
    workshop: false,
    pin: undefined,
    photo: undefined,
    view: undefined,
    draft: undefined,
    crop: undefined,
    moving: undefined,
  },
  {
    whileUsed: () => () => setSafeView(false),
  },
);

export const fit = { zoom: 1, cx: 0.5, cy: 0.5, turn: 0 };
export const focusRect = (p: NoteRect) => ({
  ...fit,
  zoom: Math.min(5, 0.8 / Math.max(p.w, p.h)),
  cx: p.x + p.w / 2,
  cy: p.y + p.h / 2,
});
export function selectPin(id: string, photoId: string, rect: NoteRect) {
  editor.set({
    original: false,
    pin: id,
    photo: photoId,
    mode: "move",
    draft: undefined,
    crop: undefined,
    hidden: false,
    view: focusRect(rect),
  });
}
export function selectPhoto(photo: string) {
  editor.set({
    pin: "",
    photo,
    mode: "move",
    draft: undefined,
    crop: undefined,
    view: fit,
    original: false,
    hidden: false,
  });
}
