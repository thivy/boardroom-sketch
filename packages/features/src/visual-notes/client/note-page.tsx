import { noteSessions, type LibraryEntry, type VisualNote } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@app/ui/components/dialog";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { cn } from "@app/ui/lib/utils";
import {
  ChevronLeftIcon,
  AlertCircleIcon,
  ImagesIcon,
  LoaderCircleIcon,
  LayersIcon,
  PencilIcon,
  Trash2Icon,
} from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { PhotoCanvas } from "@app/features/visual-notes/client/canvas";
import { startCapture } from "@app/features/visual-notes/client/capture";
import { Connections, type OpenMeeting } from "@app/features/visual-notes/client/connections";
import { editor, selectPhoto, selectPin } from "@app/features/visual-notes/client/editor-store";
import { EditDetails, Pins } from "@app/features/visual-notes/client/inspector";
import {
  imageUrl,
  type OpenNote,
  type SaveNote,
  useNotes,
  useWriteNote,
  useDeleteNote,
} from "@app/features/visual-notes/client/notes";
import { ReadBoard } from "@app/features/visual-notes/client/read-board";
import { Workshop } from "@app/features/visual-notes/client/workshop";

const details = createStore({ open: false });
type Props = {
  id: string;
  initialPin?: string;
  initialPhoto?: string;
  pages: LibraryEntry[];
  openMeeting: OpenMeeting;
  openPoc: (id: number, version: number) => void;
  openNote: OpenNote;
  from?: number;
  home: (occurrenceId?: number) => void;
};

export function NotePage(props: Props) {
  const notes = useNotes();
  const note = notes.data?.find((n) => n.id === props.id);
  if (notes.isPending) return <p className="p-6">Opening visual note…</p>;
  if (!note || notes.isError)
    return (
      <div className="grid justify-items-start gap-3 p-6">
        <p role="alert">{notes.error?.message ?? "This visual note is no longer available."}</p>
        <Button onClick={() => props.home()}>Workspace</Button>
      </div>
    );
  return <Editor {...props} note={note} notes={notes.data} />;
}

function Editor({
  note,
  notes,
  initialPin,
  initialPhoto,
  from,
  home,
  openMeeting,
  openPoc,
  openNote,
  pages,
}: Props & { note: VisualNote; notes: VisualNote[] }) {
  const write = useWriteNote();
  const remove = useDeleteNote();
  const editing = details.useStore((s) => s.open);
  const photoId = editor.useStore((s) => s.photo) ?? initialPhoto;
  const pinId = editor.useStore((s) => s.pin) ?? initialPin;
  const pin = note.pins.find((p) => p.id === pinId);
  const photo = note.photos.find((p) => p.id === (pin?.photoId ?? photoId)) ?? note.photos[0];
  const tab = editor.useStore((s) => s.tab);
  const workshop = editor.useStore((s) => s.workshop);
  const save: SaveNote = async (changes, account) => {
    await write.mutateAsync({ note: { ...note, ...changes }, account });
  };
  const select = (id: string) => {
    const target = note.pins.find((p) => p.id === id);
    if (target) selectPin(id, target.photoId, target);
  };
  const tabs = ["Notes", "Connections"] as const;
  const panel = { note, pin, save, select };
  const warning = write.error ?? remove.error;
  const sessions = noteSessions(note);
  const parent = from && sessions.has(from) ? from : sessions.values().next().value;
  const source = parent
    ? pages.find((p) => p.occurrence.id === parent)?.occurrence.title || "Session"
    : "Workspace";
  const back = () => home(parent);
  return (
    <div className="@container/note flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={back}
          aria-label={`Back to ${source}`}
          title={source}
        >
          <ChevronLeftIcon />
          <span className="hidden max-w-44 truncate @3xl/note:inline">{source}</span>
        </Button>
        <Dialog open={editing} onOpenChange={(open) => details.set({ open })}>
          <DialogTrigger
            render={
              <Button
                variant="ghost"
                size="auto"
                className="min-w-0 flex-1 justify-start p-2 @max-lg/note:basis-[calc(100%-4rem)]"
              >
                <span className="truncate text-base font-semibold">{note.title}</span>
                <PencilIcon className="ms-2 size-3 text-muted-foreground" />
              </Button>
            }
          />
          <DialogContent>
            <DialogTitle className="text-lg font-semibold">Visual note details</DialogTitle>
            <EditDetails note={note} save={save} close={() => details.reset()} />
            {warning && <p role="alert">{warning.message}</p>}
          </DialogContent>
        </Dialog>
        {!workshop && (
          <Button variant="secondary" onClick={() => editor.set({ workshop: true })}>
            <LayersIcon />
            Workshop
          </Button>
        )}
        <Dialog>
          <DialogTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label="Delete visual note">
                <Trash2Icon />
              </Button>
            }
          />
          <DialogContent>
            <DialogTitle className="font-semibold">Delete this visual note?</DialogTitle>
            <p className="text-sm">
              This removes the photos, thumbnails, pins, drawings, working board and source links.
              Meetings and thoughts are kept.
            </p>
            <div className="flex justify-end gap-2">
              <DialogClose render={<Button variant="ghost">Cancel</Button>} />
              <Button
                variant="destructive"
                data-agent-confirm="Deletes this visual note and its photos"
                disabled={remove.isPending}
                onClick={async () => {
                  await remove.mutateAsync(note.id);
                  back();
                }}
              >
                Delete permanently
              </Button>
            </div>
            {remove.error && <p role="alert">{remove.error.message}</p>}
          </DialogContent>
        </Dialog>
      </header>
      {warning && (
        <p role="alert" className="p-2 text-sm text-destructive">
          {warning.message}
        </p>
      )}
      {workshop ? (
        <ErrorBoundary label="Workshop" onClose={() => editor.set({ workshop: false })}>
          <Workshop
            note={note}
            photo={photo}
            pin={pin}
            save={save}
            select={(id) => {
              select(id);
              editor.set({ workshop: false, tab: "Notes" });
            }}
            close={() => editor.set({ workshop: false })}
          />
        </ErrorBoundary>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(18rem,48%)_minmax(0,1fr)] overflow-auto @3xl/note:grid-cols-[minmax(0,1fr)_22rem] @3xl/note:grid-rows-[minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col gap-2 p-3">
            <ErrorBoundary key={photo.id} label="Photo canvas">
              <PhotoCanvas
                photo={photo}
                pin={pin}
                pins={note.pins.filter((p) => p.photoId === photo.id)}
              />
            </ErrorBoundary>
            <div className="flex shrink-0 items-center gap-2 overflow-x-auto p-1">
              {note.photos.map((p, i) => (
                <Button
                  key={p.id}
                  size="auto"
                  variant="bare"
                  aria-pressed={photo.id === p.id}
                  aria-label={`Photo ${i + 1}: ${p.caption}`}
                  onClick={() => {
                    selectPhoto(p.id);
                    editor.set({ tab: "Notes" });
                  }}
                  className={cn(
                    "relative h-12 w-16 overflow-hidden rounded-lg",
                    photo.id === p.id &&
                      "ring-2 ring-highlight ring-offset-2 ring-offset-background",
                  )}
                >
                  <img alt="" className="size-full object-cover" src={imageUrl(p.id, true)} />
                  {p.analysis && (
                    <span className="absolute start-1 top-1 rounded bg-black/75 p-1 text-white">
                      {p.analysis === "running" ? (
                        <LoaderCircleIcon aria-label="Analysing" className="size-3 animate-spin" />
                      ) : (
                        <AlertCircleIcon
                          aria-label="Analysis needs attention"
                          className="size-3 text-amber-300"
                        />
                      )}
                    </span>
                  )}
                  <span className="absolute end-1 bottom-1 rounded bg-black/70 px-1 text-xs text-white">
                    {i + 1}
                  </span>
                </Button>
              ))}
              <Button variant="secondary" size="sm" onClick={() => startCapture({ note })}>
                <ImagesIcon />
                Add photos
              </Button>
            </div>
          </div>
          <aside className="min-h-0 min-w-0 overflow-y-auto border-t @3xl/note:border-t-0 @3xl/note:border-s">
            <div className="sticky top-0 z-10 overflow-x-auto border-b bg-background p-3 @max-sm/note:px-1">
              <SegmentedControl
                aria-label="Visual note panel"
                value={tab}
                onValueChange={(v) => {
                  const tab = tabs.find((t) => t === v);
                  if (tab) editor.set({ tab });
                }}
              >
                {tabs.map((t) => (
                  <SegmentedControlItem value={t} key={t} className="px-2 text-xs">
                    {t}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4" key={tab}>
              {tab === "Notes" && (
                <>
                  <ErrorBoundary key={`read:${photo.id}`} label="Photo analysis">
                    <ReadBoard note={note} photo={photo} pin={pin} save={save} />
                  </ErrorBoundary>
                  <ErrorBoundary key={`pins:${pin?.id ?? photo.id}`} label="Post-its">
                    <Pins {...panel} photo={photo} />
                  </ErrorBoundary>
                </>
              )}
              {tab === "Connections" && (
                <ErrorBoundary key={pin?.id ?? photo.id} label="Connections">
                  <Connections
                    {...panel}
                    notes={notes}
                    pages={pages}
                    openMeeting={openMeeting}
                    openPoc={openPoc}
                    openNote={openNote}
                  />
                </ErrorBoundary>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
