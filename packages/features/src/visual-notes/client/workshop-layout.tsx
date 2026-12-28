"use client";

import { vars } from "@app/ui/lib/utils";
import type { NotePhoto } from "@app/contracts";
import type { ReactNode } from "react";
import { Choice } from "@app/features/visual-notes/client/fields";
import { imageUrl } from "@app/features/visual-notes/client/notes";

export function PhotoLayer({ photo, children }: { photo: NotePhoto; children?: ReactNode }) {
  return (
    <div
      className="absolute inset-0 m-auto h-fit w-[min(100cqw,var(--fit))] aspect-(--ratio) overflow-hidden rounded-control"
      style={vars({
        "--fit": `${(100 * photo.width) / photo.height}cqh`,
        "--ratio": `${photo.width}/${photo.height}`,
      })}
    >
      <img
        draggable={false}
        className="block w-full"
        width={photo.width}
        height={photo.height}
        src={imageUrl(photo.id)}
        alt={photo.caption || "Workshop photo"}
      />
      {children}
    </div>
  );
}

export function Inspector({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="flex min-h-0 min-w-0 flex-col gap-4 overflow-auto border-t bg-card p-4 wrap-anywhere @3xl:border-t-0 @3xl:border-l">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      {children}
    </aside>
  );
}

export function Picker({
  label,
  items,
  value,
  choose,
}: {
  label: string;
  items: { value: string; label: string }[];
  value: string;
  choose: (value: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <span className="section-label">{label}</span>
      <Choice label={label} options={items} value={value} change={choose} />
    </div>
  );
}
