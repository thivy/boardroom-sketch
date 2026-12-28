import type { Housekeeping, TranscriptStore } from "@app/contracts";
import { z } from "zod";
import {
  errorMessage,
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";
import type { Recorder } from "@app/features/captions/server/recorder";

/** How long a deleted meeting can be brought back. */
export const UNDO_MS = 60 * 60 * 1000;
const MAX_TITLE = 200;

const offset = z
  .number()
  .int()
  .min(0)
  .max(24 * 60 * 60 * 1000);
const transcript = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE),
  emptyId: z.number().int().positive().optional(),
  cues: z
    .array(
      z.object({
        speaker: z.string().trim().min(1).max(512),
        text: z.string().trim().min(1).max(100_000),
        start: offset,
        end: offset,
      }),
    )
    .min(1)
    .max(30_000),
});

export async function importTranscript(request: Request, store: TranscriptStore) {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  if (Number(request.headers.get("content-length")) > 16 * 1024 * 1024)
    return json({ error: "Transcript exceeds 16 MB." }, 413);
  const parsed = transcript.safeParse(await readJson(request));
  if (!parsed.success)
    return json(
      { error: "Invalid transcript. Check the speaker names, text and timestamps." },
      400,
    );
  const { title, cues, emptyId } = parsed.data;
  if (cues.some((c, i) => c.end < c.start || (i > 0 && c.start < cues[i - 1].start)))
    return json({ error: "Transcript timestamps must be in order." }, 400);
  if (emptyId !== undefined && (await store.getOccurrence(emptyId))?.occurrence.kind !== "empty")
    return json({ error: "This workspace item is no longer empty." }, 409);
  return json({ id: await store.importTranscript(title, cues, emptyId) }, 201);
}

export async function createEmpty(request: Request, store: TranscriptStore) {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  return json(await store.createEmpty(Date.now()), 201);
}

/** `GET [?meeting=<id>]`: every occurrence, or those of one series, newest first. */
export async function listOccurrences(request: Request, store: TranscriptStore): Promise<Response> {
  return json(
    await store.listOccurrences({ meetingId: queryParam(request, "meeting") ?? undefined }),
  );
}

/** `GET ?id=<id>`: one occurrence with every line and gap in it. */
export async function getOccurrence(request: Request, store: TranscriptStore): Promise<Response> {
  const id = idParam(request, "id");
  if (id === undefined) return json({ error: "Missing or invalid id" }, 400);
  const transcript = await store.getOccurrence(id);
  return transcript ? json(transcript) : json({ error: "No such meeting" }, 404);
}

/** `PATCH ?id=<id> {title}` */
export async function updateOccurrence(
  request: Request,
  store: TranscriptStore,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const id = idParam(request, "id");
  if (id === undefined) return json({ error: "Missing or invalid id" }, 400);
  const { title } = await readJson<{ title: unknown }>(request);
  if (typeof title !== "string" || title.length > MAX_TITLE) {
    return json({ error: `Title must be text of at most ${MAX_TITLE} characters` }, 400);
  }
  const updated = await store.updateOccurrence(id, { title });
  return updated ? json(updated) : json({ error: "No such meeting" }, 404);
}

/** `DELETE ?id=<id>`: hides an occurrence for an hour, then deletes it for good. */
export async function deleteOccurrence(
  request: Request,
  house: Housekeeping,
  recorder: Recorder,
): Promise<Response> {
  const id = idParam(request, "id");
  if (id === undefined) return json({ error: "Missing or invalid id" }, 400);
  if (recorder.isRecording({ id })) {
    return json({ error: "Stop the recording before deleting it" }, 409);
  }
  await house.deleteOccurrence(id);
  return json({ undoMs: UNDO_MS });
}

/** `POST {id, action: "restore" | "split" | "join", sessionId?}`: brings one back, or regroups recordings. */
export async function arrangeOccurrence(
  request: Request,
  house: Housekeeping,
  recorder: Recorder,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { id, action, sessionId } = await readJson<{
    id: number;
    action: string;
    sessionId: number;
  }>(request);
  if (!Number.isInteger(id)) return json({ error: "Missing id" }, 400);
  if (action === "restore") {
    await house.restoreOccurrence(id!);
    return json({ id });
  }
  if (recorder.isRecording({ id: id! })) {
    return json({ error: "Stop the recording before regrouping it" }, 409);
  }
  try {
    if (action === "split" && Number.isInteger(sessionId)) {
      return json({ id: await house.split(sessionId!) });
    }
    if (action === "join") return json({ id: await house.join(id!) });
  } catch (error) {
    return json({ error: errorMessage(error, "Could not regroup the recordings") }, 409);
  }
  return json({ error: "Unknown action" }, 400);
}
