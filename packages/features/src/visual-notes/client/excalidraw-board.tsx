"use client";

import type { NotePhoto, NotePin, VisualScene } from "@app/contracts";
import {
  Excalidraw,
  convertToExcalidrawElements,
  getDataURL,
  hashElementsVersion,
  loadFromBlob,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import { toast } from "@app/ui/components/toast";
import { useMutation } from "@tanstack/react-query";
import { useMemo } from "react";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { imageUrl } from "@app/features/visual-notes/client/notes";
import { cutout, vectorMark } from "@app/features/visual-notes/client/board-artwork";

export async function prepareBoard(photo: NotePhoto, pins: NotePin[], saved: VisualScene | null) {
  const prior = saved
    ? await loadFromBlob(new Blob([saved.scene], { type: "application/json" }), null, null)
    : null;
  const seen = new Set(saved?.pinIds);
  const fresh = pins.filter((p) => !seen.has(p.id));
  const shapes: ExcalidrawElementSkeleton[] = [];
  const scale = 2000 / Math.max(photo.width, photo.height);
  const w = photo.width * scale,
    h = photo.height * scale;
  const files = prior?.files ?? {};
  const marks = (photo.marks ?? []).filter((mark) => !seen.has(mark.id));
  const source = new Image();
  if (marks.some((mark) => mark.type === "illustration")) {
    source.src = imageUrl(photo.id);
    await source.decode();
  }
  for (const mark of marks) {
    const shape = vectorMark(mark, w, h);
    if (shape.type === "image") {
      const id = shape.fileId;
      files[id] = {
        id,
        mimeType: "image/jpeg",
        dataURL: await getDataURL(await cutout(source, mark)),
        created: Date.now(),
      };
    }
    shapes.push(shape);
    seen.add(mark.id);
  }
  for (const pin of fresh) {
    const width = pin.w * w,
      height = pin.h * h;
    const fontSize = Math.max(
      8,
      Math.min(width / 7, height / 6, Math.sqrt((width * height) / (pin.text.length + 1)) * 0.75),
    );
    shapes.push({
      id: `pin-${pin.id}`,
      type: "rectangle",
      x: pin.x * w,
      y: pin.y * h,
      width,
      height,
      backgroundColor: pin.paper ?? "#ffe88b",
      fillStyle: "solid",
      strokeColor: "transparent",
      roughness: 0,
      angle: ((pin.angle ?? 0) * Math.PI) / 180,
      label: {
        text: pin.text,
        fontSize,
        fontFamily: 2,
        strokeColor: "#000000",
        textAlign: "center",
        verticalAlign: "middle",
      },
      customData: { pinId: pin.id },
    });
  }
  const byId = new Map(fresh.map((p) => [p.id, p]));
  for (const pin of fresh) {
    for (const id of pin.next) {
      const end = byId.get(id);
      if (!end || id === pin.id) continue;
      const dx = (end.x + end.w / 2 - pin.x - pin.w / 2) * w,
        dy = (end.y + end.h / 2 - pin.y - pin.h / 2) * h;
      if (Math.hypot(dx, dy) < 1) continue;
      // Trim the connector to the paper edges so it does not cross either label.
      const edge = (p: NotePin) =>
        Math.min(0.46, 0.5 / Math.max(Math.abs(dx) / (p.w * w), Math.abs(dy) / (p.h * h)));
      const start = edge(pin),
        span = 1 - start - edge(end);
      const x = (pin.x + pin.w / 2) * w + dx * start,
        y = (pin.y + pin.h / 2) * h + dy * start;
      shapes.push({
        type: "arrow",
        x,
        y,
        points: [
          [0, 0],
          [dx * span, dy * span],
        ],
        start: { id: `pin-${pin.id}` },
        end: { id: `pin-${id}` },
        roughness: 0,
      });
    }
  }
  const added = convertToExcalidrawElements(shapes, { regenerateIds: false });
  return {
    revision: saved?.revision ?? 0,
    pinIds: [...seen, ...fresh.map((p) => p.id)],
    data: {
      elements: [...(prior?.elements ?? []), ...added],
      files,
      appState: { viewBackgroundColor: prior?.appState.viewBackgroundColor ?? "#ffffff" },
    },
  };
}

type Initial = Awaited<ReturnType<typeof prepareBoard>>;

function createWriter(initial: Initial, write: (change: VisualScene) => Promise<number>) {
  let revision = initial.revision;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let saving = false;
  let version: string | undefined;
  let snapshot: (() => string) | undefined;
  let api: ExcalidrawImperativeAPI | undefined;
  const fit = () =>
    api?.scrollToContent(undefined, { fitToContent: true, viewportZoomFactor: 0.75 });
  async function flush() {
    clearTimeout(timer);
    if (!snapshot || saving) return;
    saving = true;
    dirty = false;
    try {
      const scene = snapshot();
      revision = await write({ scene, pinIds: initial.pinIds, revision });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save this drawing.";
      toast("Board not saved", { description: message });
      saving = false;
      dirty = true;
      return;
    }
    saving = false;
    if (dirty) void flush();
  }
  return {
    mount(element: HTMLDivElement | null) {
      if (!element) return;
      return () => {
        if (dirty) void flush();
      };
    },
    attach(instance: ExcalidrawImperativeAPI) {
      api = instance;
    },
    changed(...[elements, state, files]: Parameters<NonNullable<ExcalidrawProps["onChange"]>>) {
      if (state.isLoading) return;
      const next = `${hashElementsVersion(elements)}:${state.viewBackgroundColor}:${Object.keys(files).length}`;
      if (version === next) return;
      // Excalidraw clears its scene on unmount, before the pending write is flushed.
      const drawing = elements.slice();
      const background = state.viewBackgroundColor;
      const images = { ...files };
      snapshot = () =>
        serializeAsJSON(drawing, { viewBackgroundColor: background }, images, "local");
      if (version === undefined) {
        version = next;
        requestAnimationFrame(fit);
        return;
      }
      version = next;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 750);
    },
  };
}

export function ExcalidrawBoard({ url, initial }: { url: string; initial: Initial }) {
  const { mutateAsync } = useMutation({
    mutationFn: async (change: VisualScene) =>
      (await request<{ revision: number }>(url, jsonRequest("PUT", change))).revision,
    gcTime: 0,
  });
  const { mount, attach, changed } = useMemo(
    () => createWriter(initial, mutateAsync),
    [initial, mutateAsync],
  );
  return (
    <div
      ref={mount}
      className="relative min-h-0 min-w-0 flex-1"
      role="region"
      aria-label="Excalidraw board"
    >
      <Excalidraw
        initialData={initial.data}
        excalidrawAPI={attach}
        handleKeyboardGlobally={false}
        theme="light"
        aiEnabled={false}
        validateEmbeddable={false}
        UIOptions={{ canvasActions: { saveToActiveFile: false, toggleTheme: false } }}
        onChange={changed}
      />
    </div>
  );
}
