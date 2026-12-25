import { agents } from "@app/agents";
import {
  AccountError,
  accountKey,
  type AccountRef,
  type ActiveAccount,
  type NotePhoto,
  type StructuredModel,
  type VisualNote,
  type VisualNoteStore,
} from "@app/contracts";
import { replaceReading } from "./read-result";
import { rejectedBoardSchema, validPreview } from "./read";
import { consistent } from "./validation";

type Job = {
  noteId: string;
  photoId: string;
  controller: AbortController;
  state: NonNullable<NotePhoto["analysis"]>;
};

export function createPhotoAnalysis(
  store: VisualNoteStore,
  active: ActiveAccount,
  openModel: (account: AccountRef) => StructuredModel,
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

  async function analyse(job: Job, account: AccountRef) {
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
    const { value } = await agents.readPostIts.run(
      openModel(account),
      { jpegBase64 },
      controller.signal,
    );
    // Merge into the latest version, not the one from before the model call.
    for (let attempt = 0; attempt < 3; attempt++) {
      const latest = await current(job);
      if (!latest) return;
      const updated = replaceReading(latest, photoId, value, jpegBase64);
      if (updated.pins.length > 2000 || !consistent(updated, latest, []))
        throw new Error("Invalid board reading");
      if (await store.save(updated, [])) return;
    }
    throw new Error("Board changed while saving the reading");
  }

  async function run(batch: Job[], expected?: string) {
    let account = expected;
    for (const job of batch) {
      if (job.controller.signal.aborted) continue;
      try {
        const selected = await active.require();
        account ??= accountKey(selected);
        if (account !== accountKey(selected))
          throw new AccountError("changed", "Check the selected account.");
        if (!job.controller.signal.aborted) await analyse(job, selected);
        if (!job.controller.signal.aborted) jobs.delete(key(job.noteId, job.photoId));
      } catch (error) {
        if (!job.controller.signal.aborted)
          job.state =
            error instanceof AccountError
              ? "account"
              : rejectedBoardSchema(error)
                ? "schema"
                : "failed";
      }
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
    void run(batch, account);
  }

  return { status, start, cancel };
}
