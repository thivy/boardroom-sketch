import {
  type VisualNote,
  noteParents,
  type NoteParent,
  type OccurrenceCaption,
} from "@app/contracts";
import { Input } from "@app/ui/components/input";
import { Button } from "@app/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { ImagesIcon, LockKeyholeIcon, XIcon } from "lucide-react";
import { cloneElement } from "react";
import { createStore } from "../../shared/client/create-store";
import { plural } from "../../shared/client/format";
import { editor, selectPhoto, selectPin } from "./editor-store";
import { imageUrl, type OpenNote, useWriteNote } from "./notes";
import { AddNote } from "./capture";

const filters = createStore({ date: "" });
export function findNotes(notes: VisualNote[], query: string) {
  const matches = (s: string) => s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  return notes.flatMap((note) => {
    const pins = note.pins.filter((p) => matches(p.text));
    const photo = note.photos.find((p) => matches(p.caption));
    if (
      !pins.length &&
      !photo &&
      ![note.title, note.category, note.date, ...note.tags].some(matches)
    )
      return [];
    return [
      {
        note,
        pin: pins[0],
        photoId: pins[0]?.photoId ?? photo?.id ?? note.photos[0].id,
        count: pins.length,
      },
    ];
  });
}

export function noteResults(notes: VisualNote[], query: string, open: OpenNote) {
  return findNotes(notes, query)
    .slice(0, 12)
    .map(({ note, pin, photoId, count }) =>
      cloneElement(
        open(note.id, pin?.id, photoId),
        {
          key: note.id,
          onClick: (event: React.MouseEvent) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            editor.reset();
            if (pin) selectPin(pin.id, photoId, pin);
            else selectPhoto(photoId);
          },
          className: "flex items-center gap-3 rounded-lg p-2 hover:bg-muted focus-visible:bg-muted",
        },
        <>
          <img className="size-12 rounded-md object-cover" alt="" src={imageUrl(photoId, true)} />
          <span className="grid min-w-0 text-sm">
            <strong className="truncate">{pin?.text ?? note.title}</strong>
            <span className="truncate text-xs text-muted-foreground">
              {pin ? `${note.title} · ${plural(count, "note")}` : note.tags.join(", ")} ·{" "}
              {note.date}
            </span>
          </span>
        </>,
      ),
    );
}

export function NoteLibrary({
  notes,
  list,
  open,
  filtering,
  heading,
}: {
  notes: VisualNote[];
  list: boolean;
  open: OpenNote;
  filtering: boolean;
  heading?: string;
}) {
  const date = filters.useStore((s) => s.date);
  const shown = filtering && date ? notes.filter((n) => n.date === date) : notes;
  return (
    <section aria-label="Visual notes" className="grid min-w-0 gap-3" data-private="">
      {filtering ? (
        <div className="flex flex-wrap gap-2">
          <Input
            type="date"
            aria-label="Filter capture date"
            value={date}
            onValueChange={(date) => filters.set({ date })}
            className="w-auto"
          />
        </div>
      ) : (
        heading && <h3 className="section-label">{heading}</h3>
      )}
      {!shown.length && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {notes.length
            ? "No captures match these filters."
            : "Add a photo of a Post-it board here."}
        </p>
      )}
      <ul
        className={
          list
            ? "divide-y border-y"
            : "grid gap-x-5 gap-y-6 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]"
        }
      >
        {shown.map((note) => (
          <li className="min-w-0" key={note.id}>
            {cloneElement(
              open(note.id),
              {
                className: list
                  ? "flex items-center gap-3 rounded-xl p-3 hover:bg-muted"
                  : "group block rounded-xl outline-offset-2",
              },
              <>
                <span
                  className={
                    list
                      ? "block size-10 shrink-0 overflow-hidden rounded-lg"
                      : "relative block h-40 overflow-hidden rounded-xl bg-muted"
                  }
                >
                  <img
                    loading="lazy"
                    src={imageUrl(note.photos[0].id, true)}
                    alt=""
                    className="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                  />
                  {!list && (
                    <span className="absolute end-2 bottom-2 flex items-center gap-1.5 rounded-lg bg-black/70 px-2 py-1 text-xs text-white">
                      <ImagesIcon className="size-3.5" />
                      {note.photos.length}
                    </span>
                  )}
                </span>
                <span className={list ? "grid min-w-0 gap-1" : "grid min-w-0 gap-1 px-1 pt-3"}>
                  <span className="truncate text-sm font-semibold">
                    {note.confidential && <LockKeyholeIcon className="me-1 inline size-3.5" />}
                    {note.title}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {note.date} ·{" "}
                    {note.photos.some((p) => p.analysis === "running")
                      ? "Detecting Post-its…"
                      : note.photos.some((p) => p.detection) || note.pins.some((p) => p.paper)
                        ? plural(note.pins.filter((p) => p.paper).length, "Post-it")
                        : note.category}
                  </span>
                  {!!note.tags.length && (
                    <span className="truncate text-xs text-highlight">
                      {note.tags.map((tag) => `#${tag}`).join("  ")}
                    </span>
                  )}
                </span>
              </>,
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RecoverNotes({ notes, parent }: { notes: VisualNote[]; parent: NoteParent }) {
  const write = useWriteNote();
  const unfiled = notes.filter((note) => !noteParents(note).length);
  if (!unfiled.length) return null;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="sm" variant="ghost">
            Attach unfiled note
          </Button>
        }
      />
      <PopoverContent align="end" className="grid gap-2" data-private="">
        <PopoverTitle className="font-semibold">Notes without a home</PopoverTitle>
        <p className="text-xs text-muted-foreground">Choose a note to keep here.</p>
        {unfiled.map((note) => (
          <Button
            key={note.id}
            size="auto"
            variant="ghost"
            className="min-w-0 justify-start p-2"
            disabled={write.isPending}
            onClick={() =>
              write.mutate({
                note:
                  "folderId" in parent
                    ? { ...note, folderIds: [parent.folderId] }
                    : {
                        ...note,
                        links: [...note.links, { pinId: null, dismissed: false, target: parent }],
                      },
              })
            }
          >
            <img
              alt=""
              className="me-2 size-9 rounded object-cover"
              src={imageUrl(note.photos[0].id, true)}
            />
            <span className="truncate">{note.title}</span>
          </Button>
        ))}
        {write.error && (
          <p role="alert" className="text-destructive">
            {write.error.message}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function SessionNotes({
  notes,
  occurrenceId,
  title,
  open,
  onClose,
  error,
}: {
  notes: VisualNote[];
  occurrenceId: number;
  title: string;
  open: OpenNote;
  onClose: () => void;
  error?: string;
}) {
  const items = notes.filter((note) =>
    noteParents(note).some(
      (parent) => "occurrenceId" in parent && parent.occurrenceId === occurrenceId,
    ),
  );
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4" data-private="">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Visual notes</h2>
        <Button size="icon-sm" variant="ghost" aria-label="Close visual notes" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <AddNote target={{ occurrenceId }} label={title} />
        <RecoverNotes notes={notes} parent={{ occurrenceId }} />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : items.length ? (
        <NoteLibrary notes={items} list={false} filtering={false} open={open} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Capture a Post-it board here, or add one from a transcript line to link the exact moment.
        </p>
      )}
    </section>
  );
}

export function backlinks(
  notes: VisualNote[],
  occurrenceId: number,
  open: OpenNote,
  caption: OccurrenceCaption,
) {
  return notes.flatMap((note) =>
    note.links.flatMap(({ pinId, target, dismissed }) => {
      if (
        dismissed ||
        !("occurrenceId" in target) ||
        target.occurrenceId !== occurrenceId ||
        target.sessionId !== caption.sessionId ||
        target.captionId !== caption.id
      )
        return [];
      const pin = note.pins.find((p) => p.id === pinId);
      return [
        cloneElement(
          open(note.id, pin?.id),
          {
            key: `${note.id}:${pinId}:${target.sessionId}:${target.captionId}`,
            className:
              "inline-flex max-w-full items-center gap-1 rounded-md bg-highlight/10 px-2 py-1 text-xs text-highlight hover:underline",
            "data-private": "",
          },
          <>
            <ImagesIcon className="size-3 shrink-0" />
            <span className="truncate">
              {note.title}
              {pin && ` · ${pin.text}`}
            </span>
          </>,
        ),
      ];
    }),
  );
}
