import type { NotePhoto, NotePin, NoteRect } from "@app/contracts";
import {
  editor,
  fit,
  focusRect,
  selectPin,
  type PhotoView,
} from "@app/features/visual-notes/client/editor-store";

type Point = { x: number; y: number };
const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Both points are in the photo's original coordinate system, even after rotation.
export function zoomView(
  view: PhotoView,
  factor: number,
  anchor = { x: view.cx, y: view.cy },
  end = anchor,
) {
  const zoom = Math.max(0.5, Math.min(12, view.zoom * factor));
  return {
    ...view,
    zoom,
    cx: clamp(anchor.x - ((end.x - view.cx) * view.zoom) / zoom),
    cy: clamp(anchor.y - ((end.y - view.cy) * view.zoom) / zoom),
  };
}

function region(a: Point, b: Point): NoteRect {
  const x = clamp(b.x);
  const y = clamp(b.y);
  return { x: Math.min(a.x, x), y: Math.min(a.y, y), w: Math.abs(a.x - x), h: Math.abs(a.y - y) };
}

export function fitPhoto() {
  editor.set({
    surface: "photo",
    view: fit,
    crop: undefined,
    mode: "move",
    moving: undefined,
    draft: undefined,
  });
}

export function bindPhotoGestures(
  group: SVGGElement,
  photo: NotePhoto,
  pins: NotePin[],
  pin?: NotePin,
) {
  const svg = group.ownerSVGElement!;
  const pointers = new Map<number, Point>();
  const view = () => editor.get().view ?? (pin ? focusRect(pin) : fit);
  let space = false;
  let drag:
    | {
        inverse: DOMMatrix;
        view: PhotoView;
        start: Point;
        origin: Point;
        distance: number;
        pan: boolean;
        target?: string;
      }
    | undefined;

  function project(point: Point, inverse: DOMMatrix) {
    const p = new DOMPoint(point.x, point.y).matrixTransform(inverse);
    return { x: p.x / photo.width, y: p.y / photo.height };
  }

  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return { centre: a, distance: 0 };
    return {
      centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    };
  }

  function down(event: PointerEvent) {
    if (event.button > 1 || pointers.size >= 2) return;
    const inverse = group.getScreenCTM()?.inverse();
    if (!inverse) return;
    const point = { x: event.clientX, y: event.clientY };
    const pan = pointers.size > 0 || space || event.button === 1;
    const start = project(point, inverse);
    if (
      !pan &&
      editor.get().mode !== "move" &&
      (start.x !== clamp(start.x) || start.y !== clamp(start.y))
    )
      return;
    event.preventDefault();
    svg.focus({ preventScroll: true });
    svg.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point);
    const { centre, distance } = gesture();
    drag = {
      inverse,
      view: view(),
      start: distance ? project(centre, inverse) : start,
      origin: centre,
      distance,
      pan: pan || editor.get().mode === "move",
      target: !pan && event.target instanceof SVGElement ? event.target.dataset.pin : undefined,
    };
    if (distance) editor.set({ moving: undefined });
  }

  function move(event: PointerEvent) {
    if (!drag || !pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { centre, distance } = gesture();
    const end = project(centre, drag.inverse);
    if (Math.hypot(centre.x - drag.origin.x, centre.y - drag.origin.y) > 4) drag.target = undefined;
    if (drag.pan) {
      editor.set({
        view: zoomView(drag.view, drag.distance ? distance / drag.distance : 1, drag.start, end),
      });
    } else {
      editor.set({ moving: region(drag.start, end) });
    }
  }

  function finish(event: PointerEvent) {
    if (!pointers.delete(event.pointerId) || !drag) return;
    const current = drag;
    drag = undefined;
    if (event.type === "pointerup") {
      if (current.target) {
        const selected = pins.find((p) => p.id === current.target);
        if (selected) selectPin(selected, "photo");
      } else if (!current.pan) {
        const rect = region(
          current.start,
          project({ x: event.clientX, y: event.clientY }, current.inverse),
        );
        if (rect.w > 0.005 && rect.h > 0.005) {
          if (editor.get().mode === "crop")
            editor.set({ crop: rect, view: focusRect(rect), mode: "move" });
          else editor.set({ draft: rect, tab: "Notes" });
        }
      }
    }
    editor.set({ moving: undefined });
    if (pointers.size) {
      const inverse = group.getScreenCTM()?.inverse();
      const { centre } = gesture();
      if (inverse)
        drag = {
          inverse,
          view: view(),
          start: project(centre, inverse),
          origin: centre,
          distance: 0,
          pan: true,
        };
    }
  }

  function wheel(event: WheelEvent) {
    const inverse = group.getScreenCTM()?.inverse();
    if (!inverse) return;
    event.preventDefault();
    if (drag) return;
    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? svg.clientHeight
          : 1;
    const x = event.clientX;
    const y = event.clientY;
    const start = project({ x, y }, inverse);
    if (event.ctrlKey || event.metaKey) {
      const factor = Math.exp(Math.max(-0.25, Math.min(0.25, (-event.deltaY * unit) / 100)));
      editor.set({ view: zoomView(view(), factor, start) });
    } else {
      const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
      const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
      const end = project({ x: x - dx * unit, y: y - dy * unit }, inverse);
      editor.set({ view: zoomView(view(), 1, start, end) });
    }
  }

  function keydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || drag) return;
    if (event.code === "Space") space = true;
    else if (event.key === "0") fitPhoto();
    else if (event.key === "+" || event.key === "=" || event.key === "-")
      editor.set({ view: zoomView(view(), event.key === "-" ? 0.8 : 1.25) });
    else return;
    event.preventDefault();
  }
  const release = () => {
    space = false;
  };
  const controller = new window.AbortController();
  const { signal } = controller;
  svg.addEventListener("pointerdown", down, { signal });
  svg.addEventListener("pointermove", move, { signal });
  svg.addEventListener("pointerup", finish, { signal });
  svg.addEventListener("pointercancel", finish, { signal });
  svg.addEventListener("lostpointercapture", finish, { signal });
  svg.addEventListener("wheel", wheel, { signal, passive: false });
  svg.addEventListener("keydown", keydown, { signal });
  svg.addEventListener("keyup", release, { signal });
  svg.addEventListener("blur", release, { signal });
  return () => controller.abort();
}
