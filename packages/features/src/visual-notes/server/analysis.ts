import type { Agents } from "@app/agents";
import {
  AccountError,
  ModelUnavailableError,
  noteSessions,
  accountKey,
  type AccountRef,
  type ActiveAccount,
  type NotePhoto,
  type VisualNote,
  type VisualNoteStore,
} from "@app/contracts";
import { replaceReading } from "@app/features/visual-notes/server/read-result";
import { rejectedBoardSchema, validPreview } from "@app/features/visual-notes/server/read";
import { consistent } from "@app/features/visual-notes/server/validation";

type Job = {
  noteId: string;
  photoId: string;
  controller: AbortController;
  state: NonNullable<NotePhoto["analysis"]>;
};

export function createPhotoAnalysis(
  store: VisualNoteStore,
  active: ActiveAccount,
  agentsFor: (account: AccountRef, occurrenceId: number | null) => Pick<Agents, "readPostIts">,
  onRead?: (noteId: string, account: string) => Promise<void>,
) {
  const jobs = new Map<string, Job>();
  const key = (id: string, photoId: string) => `${id}:${photoId}`;

  function status(note: VisualNote) {
    return {
      ...note,
      photos: note.photos.map((photo) => ({
        ...photo,
        analysis: note.confidential ? undefined : jobs.get(key(note.id, photo.id))?.state,
      })),
    };
  }
  function cancel(id: string) {
    for (const [jobKey, job] of jobs)
      if (job.noteId === id) {
        job.controller.abort();
        jobs.delete(jobKey);
      }
  }

  async function current(job: Job) {
    const note = await store.get(job.noteId);
    if (
      job.controller.signal.aborted ||
      note?.confidential ||
      !note?.photos.some((p) => p.id === job.photoId)
    )
      return;
    return note;
  }

  async function analyse(job: Job, agents: ReturnType<typeof agentsFor>) {
    const { photoId, controller } = job;
    const bytes = await store.image(photoId, false);
    if (!bytes) throw new Error("Photo no longer available");
    const jpegBase64 = await new Bun.Image(bytes)
      .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBase64();
    if (!(await validPreview(jpegBase64)))
      throw new Error("Could not prepare a metadata-free preview");
    if (!(await current(job))) return;
    const { value, model } = await agents.readPostIts({ jpegBase64 }, controller.signal);
    // Merge into the latest version, not the one from before the model call.
    for (let attempt = 0; attempt < 3; attempt++) {
      const latest = await current(job);
      if (!latest) return;
      const updated = replaceReading(latest, photoId, value, jpegBase64, model);
      if (updated.pins.length > 2000 || !consistent(updated, latest, []))
        throw new Error("Invalid board reading");
      if (await store.save(updated, [])) return;
    }
    throw new Error("Board changed while saving the reading");
  }

  function completed(noteId: string, account: string) {
    if ([...jobs.values()].some((job) => job.noteId === noteId)) return;
    void onRead?.(noteId, account).catch((error) =>
      console.error("Could not queue a Post-it prototype", error),
    );
  }

  async function run(batch: Job[], occurrenceId: number | null, expected?: string) {
    let account = expected;
    let agents: ReturnType<typeof agentsFor> | undefined;
    for (const job of batch) {
      if (job.controller.signal.aborted) continue;
      try {
        const selected = await active.require();
        account ??= accountKey(selected);
        if (account !== accountKey(selected))
          throw new AccountError("changed", "Check the selected account.");
        agents ??= agentsFor(selected, occurrenceId);
        if (!job.controller.signal.aborted) await analyse(job, agents);
        if (!job.controller.signal.aborted) jobs.delete(key(job.noteId, job.photoId));
      } catch (error) {
        if (!job.controller.signal.aborted)
          job.state =
            error instanceof AccountError
              ? "account"
              : error instanceof ModelUnavailableError
                ? "model"
                : rejectedBoardSchema(error)
                  ? "schema"
                  : "failed";
      }
      if (account && batch.length && !batch.some((job) => job.controller.signal.aborted))
        completed(batch[0].noteId, account);
    }
  }

  function start(note: VisualNote, photoIds: string[], account?: string) {
    if (note.confidential) {
      cancel(note.id);
      return;
    }
    const batch: Job[] = [];
    for (const photoId of photoIds) {
      const jobKey = key(note.id, photoId);
      if (jobs.get(jobKey)?.state === "running") continue;
      const job: Job = {
        noteId: note.id,
        photoId,
        controller: new AbortController(),
        state: "running",
      };
      jobs.set(jobKey, job);
      batch.push(job);
    }
    void run(batch, noteSessions(note).values().next().value ?? null, account);
  }

  return { status, start, cancel, completed };
}
