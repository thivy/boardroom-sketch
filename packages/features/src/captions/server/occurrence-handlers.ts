import type { Housekeeping, TranscriptStore } from "@app/contracts";
import {
  errorMessage,
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "../../shared/server/http";
import {
  EXPORT_TYPES,
  exportFileName,
  isExportFormat,
  renderTranscript,
} from "../../shared/server/transcript-export";
import type { Recorder } from "./recorder";

/** How long a deleted meeting can be brought back. */
export const UNDO_MS = 60 * 60 * 1000;
const MAX_TITLE = 200;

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

/** `PATCH ?id=<id> {title?, confidential?}` */
export async function updateOccurrence(
  request: Request,
  store: TranscriptStore,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const id = idParam(request, "id");
  if (id === undefined) return json({ error: "Missing or invalid id" }, 400);
  const { title, confidential } = await readJson<{ title: unknown; confidential: unknown }>(
    request,
  );
  if (title !== undefined && (typeof title !== "string" || title.length > MAX_TITLE)) {
    return json({ error: `Title must be text of at most ${MAX_TITLE} characters` }, 400);
  }
  if (confidential !== undefined && typeof confidential !== "boolean") {
    return json({ error: "confidential must be true or false" }, 400);
  }
  const updated = await store.updateOccurrence(id, { title, confidential });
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

/** `GET ?id=<id>&format=txt|md|json`: the transcript as a downloadable file. */
export async function exportTranscript(
  request: Request,
  store: TranscriptStore,
): Promise<Response> {
  const id = idParam(request, "id");
  const format = queryParam(request, "format") ?? "txt";
  if (id === undefined || !isExportFormat(format)) {
    return json({ error: "Missing or invalid id or format" }, 400);
  }
  const transcript = await store.getOccurrence(id);
  if (!transcript) return json({ error: "No such meeting" }, 404);
  return new Response(renderTranscript(transcript, format), {
    headers: {
      "Content-Type": EXPORT_TYPES[format],
      "Content-Disposition": `attachment; filename="${exportFileName(transcript.occurrence, format)}"`,
    },
  });
}

const lineParams = (request: Request) => {
  const sessionId = idParam(request, "session");
  const captionId = queryParam(request, "caption");
  return sessionId !== undefined && captionId ? { sessionId, captionId } : undefined;
};

/** `GET ?session=<id>&caption=<id>`: what goes if this line is removed. */
export async function previewRemoval(request: Request, house: Housekeeping): Promise<Response> {
  const line = lineParams(request);
  if (!line) return json({ error: "Missing session or caption" }, 400);
  const preview = await house.previewRemoval(line.sessionId, line.captionId);
  return preview ? json(preview) : json({ error: "That line is already gone" }, 404);
}

/** `DELETE ?session=<id>&caption=<id>[&pocs=keep]`: removes a line and everything built from it. */
export async function removeLine(
  request: Request,
  house: Housekeeping,
  recorder: Recorder,
  forgetChats: (occurrenceId: number) => Promise<void>,
): Promise<Response> {
  const line = lineParams(request);
  if (!line) return json({ error: "Missing session or caption" }, 400);
  // The recorder first: a line Teams is still rewriting would otherwise be saved again straight away.
  recorder.forget(line.sessionId, line.captionId);
  const preview = await house.previewRemoval(line.sessionId, line.captionId);
  if (!preview) return json({ error: "That line is already gone" }, 404);
  const occurrence = await house.occurrenceOf(line.sessionId);
  if (preview.chat && occurrence !== undefined) await forgetChats(occurrence);
  await house.removeLine(line.sessionId, line.captionId, {
    pocs: queryParam(request, "pocs") !== "keep",
  });
  return json({});
}
