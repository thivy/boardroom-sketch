import { vars } from "@app/ui/lib/utils";
import type { NotePhoto, NotePin, VisualNote } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import { Input } from "@app/ui/components/input";
import { Textarea } from "@app/ui/components/textarea";
import { toast } from "@app/ui/components/toast";
import { MapPinIcon, MoveIcon } from "@app/ui/components/icons";
import { editor, selectPin } from "@app/features/visual-notes/client/editor-store";
import { NoteFields, tagsFrom } from "@app/features/visual-notes/client/fields";
import type { SaveNote } from "@app/features/visual-notes/client/notes";
import {
  editPin,
  mergePins,
  newPin,
  removePin,
} from "@app/features/visual-notes/client/pin-actions";
import { copyBoard } from "@app/features/visual-notes/client/workshop-model";
import { updateWorkshop } from "@app/features/visual-notes/client/workshop-store";

type Panel = { note: VisualNote; save: SaveNote; pin?: NotePin; select: (id: string) => void };
export function EditDetails({
  note,
  save,
  close,
}: {
  note: VisualNote;
  save: SaveNote;
  close: () => void;
}) {
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        void save({
          title: String(data.get("title")).trim(),
          tags: tagsFrom(data),
          confidential: data.has("private"),
          photos: note.photos.map((p) => ({ ...p, caption: String(data.get(p.id)) })),
        }).then(close, (error: Error) =>
          toast("Details not saved", { description: error.message }),
        );
      }}
    >
      <NoteFields note={note} />
      {note.photos.map((p, i) => (
        <label key={p.id} className="grid gap-1 text-sm">
          Caption · Photo {i + 1}
          <Input name={p.id} defaultValue={p.caption} />
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox name="private" defaultChecked={note.confidential} disabled={note.restricted} />
        Disable Copilot for this note {note.restricted && "(linked source)"}
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button type="submit">Save details</Button>
      </div>
    </form>
  );
}

export function Pins({ note, photo, pin, save, select }: Panel & { photo: NotePhoto }) {
  const draft = editor.useStore((s) => s.draft);
  const mode = editor.useStore((s) => s.mode);
  const here = note.pins.filter((p) => p.photoId === photo.id);
  const stickies = here.filter((p) => p.paper);
  const hasCopy = note.cards.some((c) => c.photoId === photo.id);
  const organise = async () => {
    if (!hasCopy) await save({ cards: [...note.cards, ...copyBoard(stickies)] });
    updateWorkshop({ mode: "board" });
    editor.set({ workshop: true });
  };
  const insights = note.insights.filter((i) => here.some((p) => i.pinIds.includes(p.id)));
  const current = mode === "pin" ? undefined : pin;
  const region = draft ?? current;
  const other = here.filter((p) => p.id !== current?.id);
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      {region && (
        <form
          key={`${current?.id ?? "new"}:${current?.text}`}
          className="grid gap-2 rounded-xl border bg-muted/30 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const text = String(data.get("text")).trim();
            const votes = Number(data.get("votes"));
            const next = current
              ? { ...current, ...draft, text, votes }
              : { ...newPin(photo.id, region, text), votes };
            void save(current ? editPin(note, next) : { pins: [...note.pins, next] }).then(
              () => selectPin(next.id, photo.id, next),
              (error: Error) => toast("Pin not saved", { description: error.message }),
            );
          }}
        >
          <label className="grid gap-1 text-xs font-medium">
            {current
              ? current.origin === "model"
                ? "Read from photo"
                : "Confirmed by me"
              : "New Post-it"}
            <Textarea
              aria-label="Post-it text"
              name="text"
              rows={3}
              required
              defaultValue={current?.text}
              placeholder="What does this say?"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="me-auto flex items-center gap-2 text-xs">
              Votes
              <Input
                className="w-16"
                type="number"
                name="votes"
                min={0}
                defaultValue={String(current?.votes ?? 0)}
              />
            </label>
            {draft && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => editor.set({ draft: undefined, mode: "move" })}
              >
                Cancel
              </Button>
            )}
            <Button size="sm" type="submit">
              {current ? "Save changes" : "Save Post-it"}
            </Button>
          </div>
          {current && !draft && other.length > 0 && (
            <Collapsible>
              <CollapsibleTrigger className="text-xs">
                Arrows to other notes · {current.next.length}
              </CollapsibleTrigger>
              <CollapsiblePanel>
                <div className="grid gap-2 py-2">
                  {other.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-xs">
                      <Checkbox
                        checked={current.next.includes(p.id)}
                        onCheckedChange={(checked) =>
                          void save({
                            pins: note.pins.map((item) =>
                              item.id === current.id
                                ? {
                                    ...item,
                                    origin: "human",
                                    next: checked
                                      ? [...item.next, p.id]
                                      : item.next.filter((id) => id !== p.id),
                                  }
                                : item,
                            ),
                          }).catch((error: Error) =>
                            toast("Arrow not saved", { description: error.message }),
                          )
                        }
                      />
                      <span className="truncate">{p.text}</span>
                    </label>
                  ))}
                </div>
              </CollapsiblePanel>
            </Collapsible>
          )}
          {current && !draft && (
            <Collapsible>
              <CollapsibleTrigger className="text-xs">Adjust, split or merge</CollapsibleTrigger>
              <CollapsiblePanel>
                <div className="grid gap-2 py-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => editor.set({ mode: "adjust" })}
                  >
                    Redraw region
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const left = { ...current, w: current.w / 2 };
                      const right = newPin(
                        photo.id,
                        { x: left.x + left.w, y: left.y, w: left.w, h: left.h },
                        "Second part",
                      );
                      const change = editPin(note, left);
                      return save({ ...change, pins: [...change.pins!, right] });
                    }}
                  >
                    Split into two notes
                  </Button>
                  {other.map((p) => (
                    <Button
                      key={p.id}
                      size="sm"
                      variant="ghost"
                      className="min-w-0 justify-start"
                      onClick={() => save(mergePins(note, current, p))}
                    >
                      <span className="truncate">Merge with {p.text}</span>
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="destructive"
                    data-agent-confirm="Removes this pin and its links"
                    onClick={() => save(removePin(note, current))}
                  >
                    Remove note and links
                  </Button>
                </div>
              </CollapsiblePanel>
            </Collapsible>
          )}
        </form>
      )}
      {stickies.length > 0 && (
        <Button variant="secondary" onClick={organise}>
          <MoveIcon />
          {hasCopy ? "Open working board" : "Organise a copy"}
        </Button>
      )}
      {here.length > 0 && (
        <h3 className="font-semibold">
          {stickies.length ? `Post-its · ${stickies.length}` : "Saved annotations"}
        </h3>
      )}
      {photo.analysedAt && (
        <p className="text-xs text-muted-foreground wrap-anywhere">
          Read Post-its · {photo.model ?? "Model not recorded"} ·{" "}
          {new Date(photo.analysedAt).toLocaleDateString()}
        </p>
      )}
      {!here.length && !draft && !photo.detection && !photo.analysis && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Choose Mark Post-it and drag around one sticky note to transcribe it yourself.
        </p>
      )}
      <div className="grid min-w-0 gap-1">
        {here.map((p) => (
          <Button
            variant={p.id === pin?.id ? "secondary" : "ghost"}
            size="auto"
            key={p.id}
            className="justify-start gap-2 px-2.5 py-2 text-start whitespace-normal"
            onClick={() => select(p.id)}
          >
            {p.paper ? (
              <span
                className="size-4 shrink-0 rounded-sm bg-(--paper)"
                style={vars({ "--paper": p.paper })}
              />
            ) : (
              <MapPinIcon className="text-highlight" />
            )}
            <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{p.text}</span>
            <span className="text-xs text-muted-foreground">{p.state}</span>
          </Button>
        ))}
      </div>
      {insights.length > 0 && (
        <section className="grid gap-3 border-t pt-4">
          <h3 className="font-semibold">Interpretation</h3>
          {insights.map((i) => (
            <div key={`${i.pinIds.join(":")}:${i.text}`} className="grid gap-1">
              {i.stale && <span className="text-xs text-amber">Check again · source changed</span>}
              <p>{i.text}</p>
              {i.pinIds.map((id) => (
                <Button
                  key={id}
                  size="xs"
                  variant="link"
                  className="min-w-0 justify-start"
                  onClick={() => select(id)}
                >
                  <span className="truncate">{note.pins.find((p) => p.id === id)?.text}</span>
                </Button>
              ))}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
