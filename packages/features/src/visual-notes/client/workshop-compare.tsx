"use client";

import { bounds, regionClasses } from "@app/features/shared/client/region";
import type { NotePhoto, NotePin } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { Slider } from "@app/ui/components/slider";
import { cn, vars } from "@app/ui/lib/utils";
import { LinkIcon } from "@app/ui/components/icons";
import { useMemo } from "react";
import { editor } from "@app/features/visual-notes/client/editor-store";
import { imageUrl } from "@app/features/visual-notes/client/notes";
import type { WorkshopProps } from "@app/features/visual-notes/client/workshop";
import { Inspector, PhotoLayer, Picker } from "@app/features/visual-notes/client/workshop-layout";
import { type Difference, differences } from "@app/features/visual-notes/client/workshop-model";
import { updateWorkshop, useWorkshop } from "@app/features/visual-notes/client/workshop-store";

const key = (d: Difference) => (d.after ?? d.before!).id;

function Wipe({
  before,
  after,
  changes,
  chosen,
}: {
  before: NotePhoto;
  after: NotePhoto;
  changes: Difference[];
  chosen?: Difference;
}) {
  const split = useWorkshop((s) => s.split);
  return (
    <div className="ruled flex min-h-0 flex-col gap-3 p-4">
      <div
        className="relative min-h-0 flex-1 [container-type:size]"
        style={vars({ "--split": `${split}%` })}
      >
        {(["before", "after"] as const).map((side) => (
          <div
            key={side}
            className={cn(
              "absolute inset-0",
              side === "before"
                ? "[clip-path:inset(0_calc(100%-var(--split))_0_0)]"
                : "[clip-path:inset(0_0_0_var(--split))]",
            )}
          >
            <PhotoLayer photo={side === "before" ? before : after}>
              {changes.map((change, i) => {
                const pin = change[side];
                if (!pin) return null;
                return (
                  <div
                    key={pin.id}
                    className={cn(
                      regionClasses,
                      "rounded-sm border-2 border-amber ring-1 ring-card",
                      change === chosen && "z-10 border-primary bg-primary/20 ring-2",
                    )}
                    style={bounds(pin)}
                  >
                    <span className="absolute top-0 left-0 rounded-br-md bg-card px-1 text-xs font-semibold text-foreground">
                      {i + 1}
                    </span>
                  </div>
                );
              })}
            </PhotoLayer>
          </div>
        ))}
        <div className="pointer-events-none absolute inset-y-0 left-(--split) w-0.5 bg-card ring-1 ring-ink/60" />
      </div>
      <div className="panel-surface flex items-center gap-3 px-3 py-2 text-xs font-medium">
        Before
        <Slider
          aria-label="Photo split"
          className="flex-1"
          value={split}
          onValueChange={(value) => updateWorkshop({ split: Number(value) })}
          format={() => `${split}% before`}
        />
        After
      </div>
    </div>
  );
}

function Crop({
  photo,
  pin: match,
  sameArea,
  side,
  missing,
}: {
  photo: NotePhoto;
  pin?: NotePin;
  sameArea?: NotePin;
  side: string;
  missing: string;
}) {
  const pin = match ?? sameArea;
  return (
    <figure className="min-w-0 text-xs">
      <div className="grid h-24 place-items-center rounded-control bg-well text-muted-foreground [container-type:size]">
        {pin ? (
          <div
            className="relative overflow-hidden w-[min(100cqw,var(--fit))] aspect-(--ratio)"
            style={vars({
              "--fit": `${(100 * pin.w * photo.width) / (pin.h * photo.height)}cqh`,
              "--ratio": `${pin.w * photo.width}/${pin.h * photo.height}`,
            })}
          >
            <img
              src={imageUrl(photo.id)}
              alt={`${side} crop`}
              className="absolute max-w-none left-(--x) top-(--y) w-(--w)"
              style={vars({
                "--w": `${100 / pin.w}%`,
                "--x": `${(-100 * pin.x) / pin.w}%`,
                "--y": `${(-100 * pin.y) / pin.h}%`,
              })}
            />
          </div>
        ) : (
          missing
        )}
      </div>
      <figcaption className="mt-1">
        <span className="font-semibold">{side}</span>
        {match ? ` · ${match.text}` : sameArea ? " · Same area, no matching pin" : ""}
      </figcaption>
    </figure>
  );
}

export function Compare({ note, photo, select, close }: WorkshopProps) {
  const beforeId = useWorkshop((s) => s.before);
  const afterId = useWorkshop((s) => s.after);
  const fullView = useWorkshop((s) => s.fullView);
  const active = useWorkshop((s) => s.change);
  const before = note.photos.find((p) => p.id === beforeId) ?? photo;
  const after =
    note.photos.find((p) => p.id === afterId && p.id !== before.id) ??
    note.photos.find((p) => p.id !== before.id);
  const changes = useMemo(
    () =>
      differences(
        note.pins.filter((p) => p.photoId === before.id),
        note.pins.filter((p) => p.photoId === after?.id),
        fullView,
      ),
    [note.pins, before.id, after?.id, fullView],
  );
  const chosen = changes.find((change) => key(change) === active) ?? changes[0];
  if (!after)
    return (
      <>
        <div className="ruled relative m-4 [container-type:size]">
          <PhotoLayer photo={photo} />
        </div>
        <Inspector title="What changed on the wall?">
          <p>Add another photo to this visual note, then pin the notes you want to compare.</p>
          <Button onClick={close}>Return to notes</Button>
        </Inspector>
      </>
    );
  const items = note.photos.map((p, i) => ({
    value: p.id,
    label: `${i + 1} · ${p.caption || "Photo"}`,
  }));
  const reset = { change: "", fullView: false, split: 50 };
  return (
    <>
      <Wipe before={before} after={after} changes={changes} chosen={chosen} />
      <Inspector title="What changed on the wall?">
        <div className="grid grid-cols-2 gap-2">
          <Picker
            label="Before"
            items={items}
            value={before.id}
            choose={(id) =>
              updateWorkshop({
                ...reset,
                before: id,
                after: id === after.id ? before.id : after.id,
              })
            }
          />
          <Picker
            label="After"
            items={items}
            value={after.id}
            choose={(id) =>
              updateWorkshop({
                ...reset,
                after: id,
                before: id === before.id ? after.id : before.id,
              })
            }
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <Checkbox
            checked={fullView}
            onCheckedChange={(value) => updateWorkshop({ fullView: value === true })}
          />
          Both photos show the whole wall
        </label>
        {chosen ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Crop
                photo={before}
                pin={chosen.before}
                sameArea={fullView ? chosen.after : undefined}
                side="Before"
                missing="No match"
              />
              <Crop
                photo={after}
                pin={chosen.after}
                sameArea={fullView ? chosen.before : undefined}
                side="After"
                missing={chosen.change === "Out of view" ? "Out of view" : "No match"}
              />
            </div>
            {chosen.change.startsWith("Moved") ? (
              <p className="text-xs">What changed? A move doesn’t mean approval.</p>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const inEditor = editor.get().workshop;
                select(key(chosen));
                close();
                if (inEditor) editor.set({ tab: "Connections" });
              }}
            >
              <LinkIcon />
              Open pin to link discussion
            </Button>
          </div>
        ) : null}
        <div className="space-y-2 border-t pt-3">
          <h3 className="font-semibold">Possible changes · {changes.length}</h3>
          <p className="text-xs leading-5 text-muted-foreground">
            Compare pin labels and positions, not pixels. Check both crops. A pin missing from a
            partial view may be off camera.
          </p>
          {changes.length === 0 ? (
            <p>Nothing different found. Check that both photos have pins.</p>
          ) : null}
          {changes.map((change, i) => (
            <Button
              key={key(change)}
              size="auto"
              variant="ghost"
              aria-pressed={chosen === change}
              className="w-full justify-start gap-2 p-2 text-left whitespace-normal aria-pressed:bg-primary/10 aria-pressed:ring-1 aria-pressed:ring-primary"
              onClick={() => updateWorkshop({ change: key(change) })}
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-well">
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">{change.change}</span>
                {change.after?.text ?? change.before?.text}
              </span>
            </Button>
          ))}
        </div>
      </Inspector>
    </>
  );
}
