import { noteSessions, type LibraryEntry, type VisualNote } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@app/ui/components/dialog";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { cn } from "@app/ui/lib/utils";
import { useMemo } from "react";
import {
  ChevronLeftIcon,
  AlertCircleIcon,
  ImageIcon,
  ImagesIcon,
  LoaderCircleIcon,
  PencilIcon,
  Trash2Icon,
  VisualNoteIcon,
} from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { PhotoCanvas } from "@app/features/visual-notes/client/canvas";
import { startCapture } from "@app/features/visual-notes/client/capture";
import { Connections, type OpenMeeting } from "@app/features/visual-notes/client/connections";
import { Drawing } from "@app/features/visual-notes/client/drawing";
import {
  editor,
  selectPhoto,
  selectPin,
  switchSurface,
} from "@app/features/visual-notes/client/editor-store";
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
  home: () => void;
};

export function NotePage(props: Props) {
  const notes = useNotes();
  const note = notes.data?.find((n) => n.id === props.id);
  if (notes.isPending) return <p className="p-6">Opening visual note…</p>;
  if (!note || notes.isError || (props.from && !noteSessions(note).has(props.from)))
    return (
      <div className="grid justify-items-start gap-3 p-6">
        <p role="alert">{notes.error?.message ?? "This visual note is no longer available."}</p>
        <Button onClick={props.home}>{props.from ? "Visual notes" : "Workspace"}</Button>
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
  const pins = useMemo(
    () => note.pins.filter((p) => p.photoId === photo.id),
    [note.pins, photo.id],
  );
  const stickies = pins.filter((p) => p.paper);
  const hasContent = stickies.length > 0 || !!photo.marks?.length;
  const canShowBoard = !!photo.detection || hasContent;
  const surface = editor.useStore((s) => s.surface);
  const mode = editor.useStore((s) => s.mode);
  const draw =
    canShowBoard &&
    mode === "move" &&
    (surface === "draw" || (surface === undefined && hasContent && (!pin || !!pin.paper)));
  const tab = editor.useStore((s) => s.tab);
  const surfaceKey = `${photo.id}:${draw}`;
  const surfaceEntrance = useEntrance("fade", surfaceKey);
  const inspectorEntrance = useEntrance("detail");
  const save: SaveNote = async (changes, account) => {
    await write.mutateAsync({ note: { ...note, ...changes }, account });
  };
  const select = (id: string) => {
    const target = note.pins.find((p) => p.id === id);
    if (target) selectPin(target);
  };
  const tabs = ["Notes", "Connections"] as const;
  const panel = { note, pin, save, select };
  const warning = write.error ?? remove.error;
  const source = from ? "Visual notes" : "Workspace";
  return (
    <div className="@container/note flex h-full min-h-0 flex-col">
      <header className="flex min-h-14 flex-wrap items-center gap-2 px-4 py-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={home}
          aria-label={`Back to ${source}`}
          title={source}
        >
          <ChevronLeftIcon />
          <span className="hidden max-w-44 truncate @3xl/note:inline">{source}</span>
        </Button>
        <Dialog open={editing} onOpenChange={(open) => details.set({ open })}>
          <DialogTrigger
            render={
              <Button variant="ghost" size="auto" className="min-w-0 flex-1 justify-start p-2">
                <span className="truncate font-serif text-sm font-medium">{note.title}</span>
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
        {canShowBoard && (
          <SegmentedControl
            aria-label="Board view"
            value={draw ? "draw" : "photo"}
            onValueChange={(value) => {
              if (value !== "draw" && value !== "photo") return;
              const selected = editor.get().boardSelection;
              switchSurface(value, stickies.find((p) => p.id === selected) ?? pin);
            }}
          >
            <SegmentedControlItem value="draw" title="Board" className="px-2 text-xs">
              <VisualNoteIcon />
              <span className="@max-lg/note:sr-only">Board</span>
            </SegmentedControlItem>
            <SegmentedControlItem value="photo" title="Photo" className="px-2 text-xs">
              <ImageIcon />
              <span className="@max-lg/note:sr-only">Photo</span>
            </SegmentedControlItem>
          </SegmentedControl>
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
              This removes the photos, thumbnails, pins, drawings and source links. Meetings and
              thoughts are kept.
            </p>
            <div className="flex justify-end gap-2">
              <DialogClose render={<Button variant="ghost">Cancel</Button>} />
              <Button
                variant="destructive"
                data-agent-confirm="Deletes this visual note and its photos"
                disabled={remove.isPending}
                onClick={async () => {
                  await remove.mutateAsync(note.id);
                  home();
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
      <ScrollArea
        className="flex-1"
        aria-label="Note editor"
        contentClassName="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(18rem,48%)_minmax(9rem,1fr)] gap-3 px-3 pb-3 @3xl/note:grid-cols-[minmax(0,1fr)_22rem] @3xl/note:grid-rows-[minmax(0,1fr)]"
      >
        <div className="flex min-h-0 flex-col gap-2">
          <div
            ref={surfaceEntrance}
            className="@container/photo relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-panel bg-shelf"
          >
            <ErrorBoundary key={surfaceKey} label={draw ? "Excalidraw board" : "Photo canvas"}>
              {draw ? (
                <Drawing photo={photo} pins={stickies} pinId={pin?.paper ? pin.id : undefined} />
              ) : (
                <PhotoCanvas photo={photo} pin={pin} pins={pins} hasContent={hasContent} />
              )}
            </ErrorBoundary>
          </div>
          <ScrollArea
            className="shrink-0"
            orientation="horizontal"
            contentClassName="flex items-center gap-2 p-1"
            aria-label="Photos"
          >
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
                  photo.id === p.id && "ring-2 ring-highlight ring-offset-2 ring-offset-background",
                )}
              >
                <img alt="" className="size-full object-cover" src={imageUrl(p.id, true)} />
                {p.analysis && (
                  <span className="absolute start-1 top-1 rounded-full bg-black/65 p-1 text-white backdrop-blur-md">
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
                <span className="absolute end-1 bottom-1 rounded-full bg-black/65 px-1.5 text-xs text-white backdrop-blur-md">
                  {i + 1}
                </span>
              </Button>
            ))}
            <Button variant="secondary" size="sm" onClick={() => startCapture({ note })}>
              <ImagesIcon />
              Add photos
            </Button>
          </ScrollArea>
        </div>
        <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-panel bg-shelf">
          <ScrollArea
            className="shrink-0 rounded-t-panel"
            orientation="horizontal"
            contentClassName="p-4 @max-sm/note:px-2"
            aria-label="Note views"
          >
            <SegmentedControl
              aria-label="Visual note panel"
              className="w-full"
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
          </ScrollArea>
          <ScrollArea
            aria-label={tab}
            ref={inspectorEntrance}
            contentClassName="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-5"
            key={tab}
          >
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
          </ScrollArea>
        </aside>
      </ScrollArea>
    </div>
  );
}
