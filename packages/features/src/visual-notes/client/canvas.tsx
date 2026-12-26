import type { NotePhoto, NotePin, NoteRect } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import {
  CropIcon,
  EyeIcon,
  EyeOffIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  RotateCwIcon,
  ScanIcon,
  StickyNoteIcon,
  ImageIcon,
} from "@app/ui/components/icons";
import { useRef, type PointerEvent } from "react";
import { editor, fit, focusRect, selectPin } from "./editor-store";
import { imageUrl } from "./notes";
import { StickyFace } from "./sticky";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
type Point = { x: number; y: number };
function region(a: Point, b: Point): NoteRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}
export function PhotoCanvas({
  photo,
  pins,
  pin,
}: {
  photo: NotePhoto;
  pins: NotePin[];
  pin?: NotePin;
}) {
  const { width: w, height: h } = photo;
  const view = editor.useStore((s) => s.view) ?? (pin ? focusRect(pin) : fit);
  const mode = editor.useStore((s) => s.mode);
  const hidden = editor.useStore((s) => s.hidden);
  const original = editor.useStore((s) => s.original);
  const stickies = pins.filter((p) => p.paper);
  const canShowBoard = !!photo.detection || stickies.length > 0;
  const board = canShowBoard && !original && mode !== "pin" && mode !== "adjust";
  const empty = board && !stickies.length && !photo.analysis;
  const visible = board ? stickies : pins;
  const moving = editor.useStore((s) => s.moving);
  const crop = editor.useStore((s) => s.crop);
  const draft = editor.useStore((s) => s.draft);
  const group = useRef<SVGGElement>(null);
  const drag = useRef<{
    inverse: DOMMatrix;
    start: Point;
    view: typeof view;
    target?: string;
  } | null>(null);
  function point(e: PointerEvent, inverse: DOMMatrix) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse);
    return { x: p.x / w, y: p.y / h };
  }
  const zoom = (by: number) =>
    editor.set({ view: { ...view, zoom: Math.max(0.5, Math.min(12, view.zoom * by)) } });
  const odd = view.turn % 180 !== 0;
  function box(r: NoteRect) {
    return { x: r.x * w, y: r.y * h, width: r.w * w, height: r.h * h };
  }
  function finish(event: PointerEvent) {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    const end = point(event, current.inverse);
    const selected = pins.find((p) => p.id === current.target);
    const rect = region(current.start, { x: clamp(end.x), y: clamp(end.y) });
    if (mode === "move") {
      if (selected && rect.w + rect.h < 0.012) selectPin(selected.id, photo.id, selected);
    } else if (rect.w > 0.005 && rect.h > 0.005) {
      if (mode === "crop") editor.set({ crop: rect, view: focusRect(rect), mode: "move" });
      else editor.set({ draft: rect, tab: "Notes" });
    }
    editor.set({ moving: undefined });
  }
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-muted/60">
      <div className="flex flex-wrap items-center justify-center gap-1 border-b bg-background/80 p-2">
        {canShowBoard && (
          <SegmentedControl
            aria-label="Board view"
            value={board ? "board" : "photo"}
            onValueChange={(value) => {
              if (value)
                editor.set({
                  original: value === "photo",
                  mode: "move",
                  draft: undefined,
                  hidden: false,
                });
            }}
          >
            <SegmentedControlItem value="board" className="px-2 text-xs">
              <StickyNoteIcon />
              Board
            </SegmentedControlItem>
            <SegmentedControlItem value="photo" className="px-2 text-xs">
              <ImageIcon />
              Photo
            </SegmentedControlItem>
          </SegmentedControl>
        )}
        {!empty && (
          <>
            {!board && (
              <Button
                size="sm"
                variant={mode === "pin" ? "default" : "secondary"}
                aria-pressed={mode === "pin"}
                onClick={() =>
                  editor.set({
                    mode: mode === "pin" ? "move" : "pin",
                    draft: undefined,
                    hidden: false,
                    tab: "Notes",
                  })
                }
              >
                <ScanIcon />
                Mark Post-it
              </Button>
            )}
            <Button size="icon-sm" variant="ghost" aria-label="Zoom out" onClick={() => zoom(0.8)}>
              <MinusIcon />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                editor.set({ view: fit, crop: undefined, mode: "move", draft: undefined })
              }
            >
              <MaximizeIcon />
              Fit board
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Zoom in" onClick={() => zoom(1.25)}>
              <PlusIcon />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Rotate view"
              onClick={() => editor.set({ view: { ...view, turn: (view.turn + 90) % 360 } })}
            >
              <RotateCwIcon />
            </Button>
            <Button
              size="icon-sm"
              variant={mode === "crop" ? "secondary" : "ghost"}
              aria-label="Crop view"
              aria-pressed={mode === "crop"}
              onClick={() =>
                editor.set({ mode: mode === "crop" ? "move" : "crop", draft: undefined })
              }
            >
              <CropIcon />
            </Button>
            {!board && (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={hidden ? "Show outlines" : "Hide outlines"}
                onClick={() => editor.set({ hidden: !hidden })}
              >
                {hidden ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
            )}
          </>
        )}
      </div>
      {empty ? (
        <div
          role="status"
          className="grid min-h-0 flex-1 place-content-center justify-items-center gap-3 overflow-auto px-6 text-center"
        >
          <StickyNoteIcon className="size-10 text-muted-foreground" strokeWidth={1.3} />
          <h2 className="text-xl font-semibold tracking-tight">
            {photo.detection === "none" ? "No Post-it notes found" : "No Post-it notes left"}
          </h2>
          <p className="max-w-xs text-sm text-muted-foreground">
            Try a closer photo with the paper edges visible, or mark a missed Post-it on the
            original.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => editor.set({ original: true, view: fit, crop: undefined })}
          >
            View original photo
          </Button>
        </div>
      ) : (
        <svg
          className={`min-h-0 w-full flex-1 touch-none select-none ${mode === "move" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"}`}
          aria-label={board ? `Digital Post-it board: ${photo.caption}` : photo.caption}
          viewBox={odd ? `${-h / 2} ${-w / 2} ${h} ${w}` : `${-w / 2} ${-h / 2} ${w} ${h}`}
          onPointerDown={(e) => {
            const inverse = group.current?.getScreenCTM()?.inverse();
            if (!inverse || !e.isPrimary || e.button !== 0) return;
            const start = point(e, inverse);
            if (mode !== "move" && (start.x < 0 || start.x > 1 || start.y < 0 || start.y > 1))
              return;
            drag.current = {
              inverse,
              start,
              view,
              target: e.target instanceof SVGElement ? e.target.dataset.pin : undefined,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !e.isPrimary) return;
            const end = point(e, d.inverse);
            if (mode === "move")
              editor.set({
                view: {
                  ...d.view,
                  cx: clamp(d.view.cx + d.start.x - end.x),
                  cy: clamp(d.view.cy + d.start.y - end.y),
                },
              });
            else editor.set({ moving: region(d.start, { x: clamp(end.x), y: clamp(end.y) }) });
          }}
          onPointerCancel={() => {
            drag.current = null;
            editor.set({ moving: undefined });
          }}
          onPointerUp={finish}
        >
          <g
            ref={group}
            transform={`rotate(${view.turn}) scale(${view.zoom}) translate(${-view.cx * w} ${-view.cy * h})`}
          >
            <defs>
              <pattern id="note-grid" width={w / 52} height={w / 52} patternUnits="userSpaceOnUse">
                <circle cx={w / 104} cy={w / 104} r={w / 1100} className="fill-foreground/15" />
              </pattern>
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
              {board ? (
                <>
                  <rect width={w} height={h} className="fill-background" />
                  <rect width={w} height={h} fill="url(#note-grid)" />
                </>
              ) : (
                <image href={imageUrl(photo.id)} width={w} height={h} />
              )}
              {!hidden &&
                visible.flatMap((p) =>
                  p.next.map((id) => {
                    const end = visible.find((target) => target.id === id);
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
                visible.map((p) => (
                  <g
                    key={p.id}
                    transform={`rotate(${p.angle ?? 0} ${(p.x + p.w / 2) * w} ${(p.y + p.h / 2) * h})`}
                  >
                    {board && (
                      <foreignObject {...box(p)} className="pointer-events-none overflow-visible">
                        <StickyFace note={p} />
                      </foreignObject>
                    )}
                    <rect
                      data-pin={p.id}
                      {...box(p)}
                      vectorEffect="non-scaling-stroke"
                      strokeWidth={pin?.id === p.id ? 3 : 2}
                      className={
                        pin?.id === p.id
                          ? "cursor-pointer fill-blue-500/10 stroke-blue-600"
                          : board
                            ? "cursor-pointer fill-transparent stroke-transparent hover:stroke-blue-500"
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
      )}
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
        {mode === "move" ? (
          <span className="truncate">
            {photo.caption}
            {!empty && " · Drag to pan"}
          </span>
        ) : (
          <span>Drag a box to {mode === "crop" ? "crop the view" : "mark one Post-it"}</span>
        )}
        {mode === "pin" && !draft && (
          <Button
            size="xs"
            variant="secondary"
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
        {!empty && <span className="tabular-nums">{Math.round(view.zoom * 100)}%</span>}
      </div>
    </div>
  );
}
