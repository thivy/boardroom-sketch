import type { NotePhoto, NotePin, NoteRect } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Toolbar, ToolbarButton } from "@app/ui/components/toolbar";
import {
  CropIcon,
  EyeIcon,
  EyeOffIcon,
  HandIcon,
  MaximizeIcon,
  RotateCwIcon,
  ScanIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@app/ui/components/icons";
import { useCallback } from "react";
import { editor, fit, focusRect } from "@app/features/visual-notes/client/editor-store";
import { imageUrl } from "@app/features/visual-notes/client/notes";
import {
  bindPhotoGestures,
  fitPhoto,
  zoomView,
} from "@app/features/visual-notes/client/photo-gestures";

export function PhotoCanvas({
  photo,
  pins,
  pin,
  hasContent,
}: {
  photo: NotePhoto;
  pins: NotePin[];
  pin?: NotePin;
  hasContent: boolean;
}) {
  const { width: w, height: h } = photo;
  const view = editor.useStore((s) => s.view) ?? (pin ? focusRect(pin) : fit);
  const mode = editor.useStore((s) => s.mode);
  const hidden = editor.useStore((s) => s.hidden);
  const moving = editor.useStore((s) => s.moving);
  const crop = editor.useStore((s) => s.crop);
  const draft = editor.useStore((s) => s.draft);
  const gestures = useCallback(
    (group: SVGGElement | null) => (group ? bindPhotoGestures(group, photo, pins, pin) : undefined),
    [photo, pins, pin],
  );
  const odd = view.turn % 180 !== 0;
  function box(r: NoteRect) {
    return { x: r.x * w, y: r.y * h, width: r.w * w, height: r.h * h };
  }
  return (
    <>
      <Toolbar
        aria-label="Photo tools"
        className="absolute top-3 left-1/2 z-10 -translate-x-1/2 flex-nowrap"
      >
        <ToolbarButton
          title="Pan"
          aria-pressed={mode === "move"}
          onClick={() => editor.set({ surface: "photo", mode: "move", draft: undefined })}
        >
          <HandIcon />
        </ToolbarButton>
        <ToolbarButton
          title="Mark Post-it"
          aria-pressed={mode === "pin"}
          onClick={() =>
            editor.set({
              surface: "photo",
              mode: mode === "pin" ? "move" : "pin",
              draft: undefined,
              hidden: false,
              tab: "Notes",
            })
          }
        >
          <ScanIcon />
        </ToolbarButton>
        <ToolbarButton
          title="Crop view"
          aria-pressed={mode === "crop"}
          onClick={() =>
            editor.set({
              surface: "photo",
              mode: mode === "crop" ? "move" : "crop",
              draft: undefined,
            })
          }
        >
          <CropIcon />
        </ToolbarButton>
        <ToolbarButton
          title="Rotate view"
          onClick={() => editor.set({ view: { ...view, turn: (view.turn + 90) % 360 } })}
        >
          <RotateCwIcon />
        </ToolbarButton>
        <ToolbarButton
          title={hidden ? "Show outlines" : "Hide outlines"}
          onClick={() => editor.set({ hidden: !hidden })}
        >
          {hidden ? <EyeIcon /> : <EyeOffIcon />}
        </ToolbarButton>
      </Toolbar>
      {!hasContent && photo.detection && !photo.analysis && mode === "move" && (
        <p
          role="status"
          className="floating-surface pointer-events-none absolute inset-x-3 top-15 z-10 mx-auto w-fit max-w-[calc(100%-1.5rem)] px-3 py-2 text-center text-xs"
        >
          {photo.detection === "none" ? "No Post-it notes found" : "No Post-it notes left"}. Use
          Mark Post-it to add one on the photo.
        </p>
      )}
      <svg
        className={`min-h-0 w-full flex-1 touch-none select-none focus-visible:-outline-offset-2 ${mode === "move" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"}`}
        role="group"
        tabIndex={0}
        aria-label={photo.caption}
        aria-description="Drag or scroll to pan. Pinch or use Ctrl or Command and scroll to zoom. Use plus, minus or 0 to zoom or fit."
        viewBox={odd ? `${-h / 2} ${-w / 2} ${h} ${w}` : `${-w / 2} ${-h / 2} ${w} ${h}`}
      >
        <g
          ref={gestures}
          transform={`rotate(${view.turn}) scale(${view.zoom}) translate(${-view.cx * w} ${-view.cy * h})`}
        >
          <defs>
            <marker
              id="note-arrow"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0 0L6 3L0 6Z" className="fill-blue-600" />
            </marker>
            <clipPath id="note-crop">
              <rect {...box(crop ?? { x: 0, y: 0, w: 1, h: 1 })} />
            </clipPath>
          </defs>
          <g clipPath="url(#note-crop)">
            <image href={imageUrl(photo.id)} width={w} height={h} />
            {!hidden &&
              pins.flatMap((p) =>
                p.next.map((id) => {
                  const end = pins.find((target) => target.id === id);
                  if (!end) return null;
                  const x = p.x + p.w / 2,
                    y = p.y + p.h / 2;
                  const dx = end.x + end.w / 2 - x,
                    dy = end.y + end.h / 2 - y;
                  return (
                    <line
                      key={`${p.id}:${id}`}
                      className="pointer-events-none stroke-blue-600"
                      markerEnd="url(#note-arrow)"
                      x1={(x + dx * 0.25) * w}
                      y1={(y + dy * 0.25) * h}
                      x2={(x + dx * 0.75) * w}
                      y2={(y + dy * 0.75) * h}
                      strokeWidth={Math.max(w, h) / 350}
                    />
                  );
                }),
              )}
            {!hidden &&
              pins.map((p) => (
                <g
                  key={p.id}
                  transform={`rotate(${p.angle ?? 0} ${(p.x + p.w / 2) * w} ${(p.y + p.h / 2) * h})`}
                >
                  <rect
                    data-pin={p.id}
                    {...box(p)}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={pin?.id === p.id ? 3 : 2}
                    className={
                      mode !== "move"
                        ? "pointer-events-none fill-transparent stroke-sky-600/70"
                        : pin?.id === p.id
                          ? "cursor-pointer fill-blue-500/10 stroke-blue-600"
                          : "cursor-pointer fill-transparent stroke-sky-600/70 hover:fill-blue-500/15"
                    }
                  >
                    <title>{p.text}</title>
                  </rect>
                </g>
              ))}
          </g>
          {(moving || draft) && (
            <rect
              {...box((moving ?? draft)!)}
              className="fill-amber-400/20 stroke-amber-500"
              vectorEffect="non-scaling-stroke"
              strokeWidth={3}
            />
          )}
        </g>
      </svg>
      <Toolbar aria-label="Photo zoom" className="absolute bottom-3 left-3 z-10 flex-nowrap gap-0">
        <ToolbarButton
          title="Zoom out"
          disabled={view.zoom <= 0.5}
          onClick={() => editor.set({ view: zoomView(view, 0.8) })}
        >
          <ZoomOutIcon />
        </ToolbarButton>
        <ToolbarButton
          title="Fit photo"
          className="w-auto gap-1.5 px-2 text-xs tabular-nums"
          onClick={fitPhoto}
        >
          <MaximizeIcon />
          {Math.round(view.zoom * 100)}%
        </ToolbarButton>
        <ToolbarButton
          title="Zoom in"
          disabled={view.zoom >= 12}
          onClick={() => editor.set({ view: zoomView(view, 1.25) })}
        >
          <ZoomInIcon />
        </ToolbarButton>
      </Toolbar>
      {mode !== "move" && !draft && (
        <div className="floating-surface pointer-events-none absolute right-3 bottom-3 z-10 flex min-h-10 items-center gap-2 p-1 text-xs @max-sm/photo:bottom-15">
          <span className="px-2">
            {mode === "crop"
              ? "Drag to crop"
              : mode === "adjust"
                ? "Drag to redraw"
                : "Drag to mark"}
          </span>
          {mode === "pin" && (
            <Button
              size="xs"
              variant="secondary"
              className="pointer-events-auto"
              onClick={() =>
                editor.set({
                  draft: {
                    x: Math.min(0.8, Math.max(0, view.cx - 0.1)),
                    y: Math.min(0.9, Math.max(0, view.cy - 0.05)),
                    w: 0.2,
                    h: 0.1,
                  },
                })
              }
            >
              Mark centre
            </Button>
          )}
        </div>
      )}
    </>
  );
}
