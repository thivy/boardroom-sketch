"use client";

import {
  accountKey,
  type BoardMark,
  type AccountRef,
  type NotePhoto,
  type NotePin,
  type VisualNote,
} from "@app/contracts";
import { Button, buttonVariants } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import {
  useIsMutating,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { LoaderCircleIcon, SparklesIcon } from "@app/ui/components/icons";
import { askForAccount } from "@app/features/shared/client/account-need";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import type { SaveNote } from "@app/features/visual-notes/client/notes";
import { MaskPhoto } from "@app/features/visual-notes/client/read-mask";
import {
  preparePreview,
  whole,
  type Preview,
} from "@app/features/visual-notes/client/read-preview";
import {
  changeMask,
  closeRead,
  cropPhoto,
  recordRead,
  startRead,
  togglePhoto,
  useRead,
} from "@app/features/visual-notes/client/read-store";

type Props = { note: VisualNote; photo: NotePhoto; pin: NotePin | undefined; save: SaveNote };
type Additions = Pick<VisualNote, "pins" | "insights"> & { marks: BoardMark[] };

async function readBatch(note: VisualNote, save: SaveNote, account: string, previews: Preview[]) {
  const results = await Promise.allSettled(
    previews.map((preview) =>
      request<Additions>(
        "/api/visual-notes/read",
        jsonRequest("POST", {
          id: note.id,
          revision: note.revision,
          account,
          approved: true,
          ...preview,
        }),
      ),
    ),
  );
  const pins = [...note.pins],
    insights = [...note.insights];
  const photos = [...note.photos];
  const status: Record<string, { count?: number; error?: string }> = {};
  results.forEach((result, i) => {
    const id = previews[i].photoId;
    if (result.status === "rejected") {
      status[id] = {
        error: result.reason instanceof Error ? result.reason.message : "Read failed.",
      };
      return;
    }
    pins.push(...result.value.pins);
    insights.push(...result.value.insights);
    const marks = result.value.marks;
    if (marks.length) {
      const index = photos.findIndex((photo) => photo.id === id);
      const photo = photos[index];
      photos[index] = {
        ...photo,
        marks: [...(photo.marks ?? []), ...marks],
        detection:
          photo.detection === "post-its" || result.value.pins.length ? "post-its" : "drawing",
      };
    }
    status[id] = { count: result.value.pins.length + marks.length };
  });
  if (
    pins.length > note.pins.length ||
    insights.length > note.insights.length ||
    photos.some((p, i) => p !== note.photos[i])
  )
    await save({ pins, insights, photos }, account);
  return status;
}

function Approval({ note, photo, pin, save }: Props) {
  const selected = useRead((s) => s.selected);
  const masks = useRead((s) => s.masks);
  const cropped = useRead((s) => s.cropped);
  const status = useRead((s) => s.status);
  const accounts = useQuery({
    queryKey: ["accounts"],
    queryFn: () => request<{ current: AccountRef | null }>("/api/accounts"),
    retry: false,
  });
  const current = accounts.data?.current;
  const account = current ? accountKey(current) : "";
  const previews = useQueries({
    queries: selected.map((id) => {
      const area = cropped && pin?.photoId === id ? pin : whole;
      const filters = masks[id] ?? [];
      return {
        queryKey: ["read-preview", id, area.x, area.y, area.w, area.h, filters],
        queryFn: ({ signal }: { signal: AbortSignal }) => preparePreview(id, area, filters, signal),
        staleTime: Infinity,
        gcTime: 0,
        retry: false,
      };
    }),
  });
  const read = useMutation({
    mutationKey: ["read-board", note.id],
    mutationFn: (images: Preview[]) => readBatch(note, save, account, images),
    retry: false,
    gcTime: 0,
    networkMode: "always",
    onSuccess: (results) => {
      recordRead(results);
      if (Object.values(results).some((result) => result.error)) void accounts.refetch();
    },
  });
  const ready = previews.flatMap((item) => (item.data ? [item.data] : []));
  const busy = read.isPending;
  const canSend = !!account && !busy && !accounts.isFetching;
  const consent = `Sends the previewed pixels to GitHub Copilot as ${account}`;
  return (
    <>
      <DialogDescription className="text-muted-foreground">
        Only the previews below go to Copilot, without location details. Drag over private areas to
        mask them or enter percentages. Originals stay unchanged. With Automatic idea capture on,
        eligible Post-its appear in Ideas. You decide when to build.
      </DialogDescription>
      <div className="grid gap-3">
        {note.photos.map(({ id, caption }, index) => {
          const checked = selected.includes(id);
          const preview = previews[selected.indexOf(id)];
          const result = status[id];
          const label = `Photo ${index + 1}`;
          return (
            <section key={id} className="grid gap-4 rounded-panel bg-well p-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-w-0 items-center gap-2">
                  <Checkbox
                    checked={checked}
                    disabled={busy}
                    onCheckedChange={(value) => togglePhoto(id, value === true)}
                  />
                  <span className="truncate">
                    {label} · {caption}
                  </span>
                </label>
                {checked && id === photo.id && pin?.photoId === id && (
                  <label className="flex items-center gap-2">
                    <Checkbox
                      checked={cropped}
                      disabled={busy || !!masks[id]?.length}
                      onCheckedChange={(value) => cropPhoto(value === true)}
                    />
                    Only this Post-it
                  </label>
                )}
                {checked && !!masks[id]?.length && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={`Undo mask on ${label}`}
                    onClick={() => changeMask(id)}
                  >
                    Undo mask ({masks[id].length})
                  </Button>
                )}
              </div>
              {preview?.isPending && <p role="status">Preparing preview…</p>}
              {preview?.isError && (
                <Button variant="outline" size="sm" onClick={() => void preview.refetch()}>
                  Retry preview for {label}
                </Button>
              )}
              {preview?.data && <MaskPhoto preview={preview.data} label={label} disabled={busy} />}
              {result?.count !== undefined && (
                <p role="status">
                  {result.count
                    ? `Read complete · ${result.count} new board item${result.count === 1 ? "" : "s"}`
                    : "No new items found in this selection."}
                </p>
              )}
              {result?.error && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p role="alert" className="text-destructive">
                    {result.error}
                  </p>
                  {preview?.data && (
                    <Button
                      data-agent-confirm={consent}
                      disabled={!canSend}
                      onClick={() => {
                        if (preview.data) read.mutate([preview.data]);
                      }}
                    >
                      Retry {label}
                    </Button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {read.isError && (
        <p role="alert" className="text-destructive">
          {read.error.message}
        </p>
      )}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 bg-popover/90 py-3 backdrop-blur-md">
        {account ? (
          <strong>GitHub Copilot · {account}</strong>
        ) : (
          <Button
            variant="secondary"
            disabled={busy || accounts.isFetching}
            onClick={() => askForAccount(() => void accounts.refetch())}
          >
            {accounts.isFetching ? "Checking account…" : "Choose GitHub account"}
          </Button>
        )}
        <div className="flex gap-2">
          <DialogClose disabled={busy} className={buttonVariants({ variant: "outline" })}>
            Done
          </DialogClose>
          <Button
            disabled={!canSend || !ready.length || ready.length !== selected.length}
            data-agent-confirm={consent}
            onClick={() => read.mutate(ready)}
          >
            {busy
              ? "Reading…"
              : `Send ${selected.length} ${selected.length === 1 ? "preview" : "previews"}`}
          </Button>
        </div>
      </div>
    </>
  );
}

export function ReadBoard(props: Props) {
  const busy = useIsMutating({ mutationKey: ["read-board", props.note.id] }) > 0;
  if (props.note.confidential)
    return <p className="text-xs text-muted-foreground">Copilot is disabled for this note.</p>;
  const running = props.note.photos.some((photo) => photo.analysis === "running");
  return (
    <div className="grid gap-2">
      <AnalysePhoto key={props.photo.id} {...props} busy={busy} />
      <Dialog
        dismissible={!busy}
        onOpenChange={(open) =>
          open ? startRead(props.photo.id, props.pin?.photoId === props.photo.id) : closeRead()
        }
      >
        <DialogTrigger
          disabled={running}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          Choose regions and mask
        </DialogTrigger>
        <DialogContent className="max-w-2xl text-sm">
          <DialogTitle className="text-xl font-semibold">Review before sending</DialogTitle>
          <Approval {...props} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AnalysePhoto({ note, photo, busy }: Props & { busy: boolean }) {
  const client = useQueryClient();
  const analyse = useMutation({
    mutationFn: (account: string) =>
      request<VisualNote>(
        "/api/visual-notes",
        jsonRequest("PATCH", {
          id: note.id,
          revision: note.revision,
          photoId: photo.id,
          account,
          approved: true,
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["visual-notes"] }),
    retry: false,
  });
  const current = () => client.getQueryData<{ current: AccountRef | null }>(["accounts"])?.current;
  const start = () => {
    const account = current();
    if (account && photo.analysis !== "account") analyse.mutate(accountKey(account));
    else
      askForAccount(() => {
        const chosen = current();
        if (chosen) analyse.mutate(accountKey(chosen));
      });
  };
  const again =
    !!photo.analysedAt || note.pins.some((p) => p.photoId === photo.id && p.origin === "model");
  const working = photo.analysis === "running" || analyse.isPending;
  const error =
    analyse.error?.message ??
    (photo.analysis === "account"
      ? "Choose a GitHub account to analyse this photo."
      : photo.analysis === "model"
        ? "Open Agent models in the linked meeting or thought and choose a model that can read photos, then retry."
        : photo.analysis === "schema"
          ? "Copilot rejected the app’s analysis format. Check for an app update."
          : photo.analysis === "failed"
            ? "Analysis failed. The previous content is unchanged. Try again."
            : undefined);
  return (
    <>
      <Button
        disabled={working || busy}
        onClick={start}
        data-agent-confirm="Send this whole photo to GitHub Copilot and replace its generated content"
      >
        {working ? (
          <>
            <LoaderCircleIcon className="animate-spin" />
            Analysing photo…
          </>
        ) : (
          <>
            <SparklesIcon />
            {again ? "Analyse again" : "Analyse photo"}
          </>
        )}
      </Button>
      {error && !working && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="text-xs text-muted-foreground">
        {working
          ? "Copilot is working in the background. You can leave this board."
          : again
            ? "Read the full board again without masks. Your edits and drawings are kept."
            : "Send a full preview to Copilot to read Post-its, handwriting and drawings."}
        {!working &&
          " Automatic idea capture can add eligible Post-its to Ideas without starting a build."}
      </p>
    </>
  );
}
