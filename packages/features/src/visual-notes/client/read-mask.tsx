"use client";

import type { PointerEvent } from "react";
import { useRef } from "react";
import { Button } from "@app/ui/components/button";
import { Input } from "@app/ui/components/input";
import type { Preview } from "@app/features/visual-notes/client/read-preview";
import { changeMask } from "@app/features/visual-notes/client/read-store";

function point(event: PointerEvent<HTMLImageElement>) {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
  const limit = (n: number) => Math.max(0, Math.min(1, n));
  return { x: limit((event.clientX - left) / width), y: limit((event.clientY - top) / height) };
}

export function MaskPhoto({
  preview,
  label,
  disabled,
}: {
  preview: Preview;
  label: string;
  disabled: boolean;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const { photoId, jpegBase64 } = preview;
  return (
    <>
      <img
        src={`data:image/jpeg;base64,${jpegBase64}`}
        alt={`Copilot preview of ${label}`}
        className="mx-auto max-h-[50vh] max-w-full cursor-crosshair touch-none rounded-lg select-none"
        draggable={false}
        onPointerDown={(event) => {
          if (disabled || !event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = point(event);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(event) => {
          const a = start.current;
          if (disabled || !a || !event.isPrimary) return;
          start.current = null;
          const b = point(event);
          const w = Math.abs(a.x - b.x),
            h = Math.abs(a.y - b.y);
          if (w && h) changeMask(photoId, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w, h });
        }}
      />
      <form
        className="flex flex-wrap items-end gap-2 text-xs"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new window.FormData(event.currentTarget);
          const value = (key: string) => Number(data.get(key)) / 100;
          changeMask(photoId, {
            x: value("Left"),
            y: value("Top"),
            w: value("Width"),
            h: value("Height"),
          });
        }}
      >
        {["Left", "Top", "Width", "Height"].map((key, index) => (
          <label key={key} className="grid w-16 gap-1">
            {key} %
            <Input
              name={key}
              aria-label={`${label} mask ${key.toLowerCase()} percent`}
              className="h-7 px-1"
              type="number"
              min={index < 2 ? 0 : 1}
              max={index < 2 ? 99 : 100}
              defaultValue={index < 2 ? "0" : "25"}
              required
              disabled={disabled}
            />
          </label>
        ))}
        <Button
          type="submit"
          variant="outline"
          size="sm"
          aria-label={`Mask area on ${label}`}
          disabled={disabled}
        >
          Mask area
        </Button>
      </form>
    </>
  );
}
