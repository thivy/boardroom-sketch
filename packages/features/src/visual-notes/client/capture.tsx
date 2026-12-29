import { bounds, regionClasses } from "@app/features/shared/client/region";
import { accountKey, type AccountRef, type NoteLink, type VisualNote } from "@app/contracts";
import { Button, buttonVariants } from "@app/ui/components/button";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { Checkbox } from "@app/ui/components/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@app/ui/components/dialog";
import { FileInput, FileInputDropzone, FileInputTrigger } from "@app/ui/components/file-input";
import { ArrowLeftIcon, ImagesIcon, VisualNoteIcon, XIcon } from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { NoteFields, tagsFrom } from "@app/features/visual-notes/client/fields";
import { useNotes, useWriteNote } from "@app/features/visual-notes/client/notes";
import { preparePhoto, type Prepared } from "@app/features/visual-notes/client/photo";

type Destination = {
  target: Extract<NoteLink["target"], { occurrenceId: number }>;
  label: string;
};
type Origin =
  (Destination & { note?: never }) | { note: VisualNote; target?: never; label?: never };
const capture = createStore<{
  origin?: Origin;
  items: Prepared[];
  busy: boolean;
  error?: string;
  generation: number;
  disabled: boolean;
}>({ items: [], busy: false, generation: 0, disabled: false });

export function startCapture(origin: Origin) {
  capture.set({
    origin,
    disabled: false,
    items: [],
    error: undefined,
    busy: false,
    generation: capture.get().generation + 1,
  });
}

async function addFiles(files: File[]) {
  const { generation } = capture.get();
  capture.set({ busy: true, error: undefined });
  for (const file of files) {
    const { origin, items } = capture.get();
    if ((origin?.note?.photos.length ?? 0) + items.length >= 40) {
      capture.set({
        error: "A visual note holds up to 40 photos. Save the rest in a second note.",
      });
      break;
    }
    try {
      const item = await preparePhoto(file);
      if (capture.get().generation !== generation) return;
      capture.set((s) => ({ items: [...s.items, item] }));
    } catch (error) {
      if (capture.get().generation !== generation) return;
      capture.set({
        error: `Could not open ${file.name}. ${error instanceof Error ? error.message : "Try a different photo."}`,
      });
    }
  }
  capture.set({ busy: false });
}

export function AddNote(origin: Destination) {
  return (
    <Button variant="secondary" size="sm" onClick={() => startCapture(origin)}>
      <VisualNoteIcon /> Add visual note
    </Button>
  );
}

export function CaptureDialog({
  open,
  account,
}: {
  open: (id: string, parent: { occurrenceId: number }) => void;
  account?: AccountRef | null;
}) {
  const source = capture.useStore((s) => s.origin);
  const notes = useNotes(!!source?.note);
  // Other photos can finish analysing while the file picker is open.
  const origin: Origin | undefined = source?.note
    ? { note: notes.data?.find((n) => n.id === source.note?.id) ?? source.note }
    : source;
  const locked = !!origin?.note?.confidential;
  const disabled = capture.useStore((s) => s.disabled) || locked;
  const selected = account ? accountKey(account) : undefined;
  const items = capture.useStore((s) => s.items);
  const busy = capture.useStore((s) => s.busy);
  const error = capture.useStore((s) => s.error);
  const write = useWriteNote();
  const close = () => {
    capture.set({ origin: undefined, items: [], generation: capture.get().generation + 1 });
    write.reset();
  };
  const submit = (form: HTMLFormElement) => {
    if (!origin) return;
    const { note, target } = origin;
    const photos = items.map((i) => i.photo);
    const next: VisualNote = note
      ? {
          ...note,
          confidential: disabled,
          photos: [...note.photos, ...photos],
        }
      : {
          title:
            photos[0].caption
              .replace(/\.[^.]+$/, "")
              .trim()
              .slice(0, 200) || "Post-it board",
          autoTitle: true,
          date: new Date().toLocaleDateString("sv-SE"),
          tags: tagsFrom(new FormData(form)),
          category: "Sticky notes",
          id: crypto.randomUUID(),
          revision: 0,
          createdAt: Date.now(),
          photos,
          confidential: disabled,
          pins: [],
          insights: [],
          retired: [],
          links: [{ target, pinId: null, dismissed: false }],
        };
    write.mutate(
      { note: next, images: items.map((i) => i.image), account: disabled ? undefined : selected },
      {
        onSuccess: () => {
          close();
          if (!origin.note) open(next.id, { occurrenceId: origin.target.occurrenceId });
        },
      },
    );
  };
  return (
    <Dialog
      open={!!origin}
      onOpenChange={(v) => {
        if (!v && !write.isPending) close();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogTitle className="text-xl font-semibold tracking-tight">
          {origin?.note ? "Add photos" : "Capture a Post-it board"}
        </DialogTitle>
        <p className="text-sm text-muted-foreground">
          Capture the whole board. Post-its, headings and drawings keep their positions in
          Excalidraw. Detailed artwork may appear as a movable image.
        </p>
        {origin?.label && <p className="text-sm text-muted-foreground">Link to {origin.label}</p>}
        <FileInput
          multiple
          value={[]}
          disabled={busy || write.isPending}
          accept={["image/jpeg", "image/png", "image/webp"]}
          onValueChange={(files) => void addFiles(files)}
          onReject={() => capture.set({ error: "Choose JPEG, PNG or WebP images." })}
        >
          <FileInputDropzone className="flex w-full flex-col items-center gap-3 rounded-panel border-0 bg-well px-4 py-7 text-center text-sm transition-colors data-dragging:bg-highlight/15">
            <ImagesIcon className="size-6 text-highlight" />
            {busy ? "Checking photos on this device…" : "Drop or paste photos here"}
            <FileInputTrigger className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Choose photos
            </FileInputTrigger>
          </FileInputDropzone>
        </FileInput>
        {items.length > 0 && (
          <section>
            <h3 className="mb-2 text-sm font-semibold">Before you erase</h3>
            <ScrollArea
              orientation="horizontal"
              viewportClassName="snap-x"
              aria-label="Selected photos"
            >
              <ul className="flex gap-3 pb-2">
                {items.map(({ photo, image }, i) => (
                  <li key={photo.id} className="w-44 shrink-0 snap-start space-y-1">
                    <div className="relative overflow-hidden rounded-lg">
                      <img
                        src={`data:image/jpeg;base64,${image.thumbnail}`}
                        alt={photo.caption}
                        className="w-full"
                      />
                      {photo.warnings.map((w) => (
                        <span
                          key={w.message}
                          style={bounds(w)}
                          className={`${regionClasses} border-2 border-amber-500 bg-amber-400/15`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1 text-xs">
                      <span className="flex-1 truncate">
                        {i + 1}. {photo.caption}
                      </span>
                      {i > 0 && (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Move photo ${i + 1} earlier`}
                          onClick={() => {
                            const order = [...items];
                            order.splice(i - 1, 0, ...order.splice(i, 1));
                            capture.set({ items: order });
                          }}
                        >
                          <ArrowLeftIcon />
                        </Button>
                      )}
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`Remove photo ${i + 1}`}
                        onClick={() =>
                          capture.set({ items: items.filter((item) => item.photo.id !== photo.id) })
                        }
                      >
                        <XIcon />
                      </Button>
                    </div>
                    {photo.warnings.map((w) => (
                      <p key={w.message} className="text-xs text-amber">
                        {w.message}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            </ScrollArea>
            {items.some((i) => i.photo.warnings.length > 0) && (
              <p className="text-xs text-muted-foreground">
                Add a close-up or keep these photos as they are.
              </p>
            )}
          </section>
        )}
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit(event.currentTarget);
          }}
        >
          {!origin?.note && <NoteFields />}
          <div className="grid gap-2 rounded-xl bg-well p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={disabled}
                disabled={locked || write.isPending}
                onCheckedChange={(checked) => capture.set({ disabled: checked === true })}
              />
              Disable Copilot for this note
            </label>
            <p className="ps-6 text-xs text-muted-foreground">
              {disabled
                ? "Photos stay on this device. Nothing is sent to Copilot."
                : `Saving sends a full preview of each new photo to GitHub Copilot${selected ? ` as ${selected}` : " using your chosen account"} for background analysis. Automatic idea capture can add eligible Post-its to Ideas without starting a build. Originals stay on this device.`}
            </p>
          </div>
          {(error || write.error) && (
            <p role="alert" className="text-sm text-destructive">
              {error ?? write.error?.message}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="me-auto text-xs text-muted-foreground max-sm:mb-1 max-sm:basis-full">
              {disabled ? "Local only" : "Saved locally · Auto-analyse"}
            </span>
            <Button variant="ghost" disabled={write.isPending} onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-agent-confirm={
                disabled ? undefined : "Save and send photo previews to GitHub Copilot"
              }
              disabled={busy || !items.length || write.isPending}
            >
              {write.isPending ? "Saving…" : origin?.note ? "Add photos" : "Save visual note"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
