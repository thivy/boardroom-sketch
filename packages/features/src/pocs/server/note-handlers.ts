import { z } from "zod";
import { interactionQuestion, sameTarget, sources } from "../note-idea";
import { json, queryParam, readJson, rejectNonJson } from "../../shared/server/http";
import { includesPrivateText, makeDraft, privateDetails } from "./note-build";
import { failure, type PocHandlerDeps } from "./poc-handlers";

const id = z.number().int().positive();
const key = z.string().min(1).max(200);
const choice = z.discriminatedUnion("action", [
  z.object({ action: z.literal("automatic"), on: z.boolean() }),
  z.object({ action: z.literal("dismiss"), pinId: key, pocId: id }),
  z.object({
    action: z.literal("compare"),
    pinId: key,
    pocId: id,
    versionId: id,
    verdict: z.enum(["works", "missing", "accepted", "review"]),
    discussion: z.object({ occurrenceId: id, sessionId: id, captionId: key }).optional(),
  }),
  z.object({
    action: z.literal("build"),
    pinIds: z.array(key).min(1).max(30),
    pocId: id.optional(),
    baseId: id.optional(),
    audience: z.string().trim().min(1).max(200),
    goal: z.string().trim().min(1).max(1000),
    unchanged: z.string().trim().max(500),
  }),
]);

export async function noteOptions(request: Request, { pocs }: PocHandlerDeps) {
  const noteId = queryParam(request, "noteId");
  return noteId ? json(await pocs.noteOptions(noteId)) : json({ error: "Missing note" }, 400);
}

export async function noteAction(request: Request, deps: PocHandlerDeps) {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const parsed = z
    .object({ noteId: key, revision: id })
    .and(choice)
    .safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "Check the source pins and the brief." }, 400);
  const body = parsed.data;
  const note = await deps.notes.get(body.noteId);
  if (!note || note.revision !== body.revision)
    return json({ error: "The note changed. Reopen it first." }, 409);
  if (body.action === "automatic") {
    await deps.pocs.setNoteAutomatic(body.on);
    return json({});
  }
  const ids = body.action === "build" ? body.pinIds : [body.pinId];
  const pins = note.pins.filter((pin) => ids.includes(pin.id));
  if (pins.length !== ids.length) return json({ error: "Check which pins still exist." }, 400);
  const poc = body.pocId ? await deps.pocs.get(body.pocId) : undefined;
  if (body.pocId && !poc) return json({ error: "No such prototype." }, 404);
  if (body.action === "dismiss") {
    await deps.pocs.dismissMatch(note.id, body.pinId, body.pocId);
    return json({});
  }
  const ready = poc?.versions.filter((version) => version.state === "ready") ?? [];
  if (body.action === "compare") {
    if (!ready.some((version) => version.id === body.versionId))
      return json({ error: "Choose a working version." }, 400);
    const { discussion, pinId, versionId, verdict } = body;
    if (
      discussion &&
      (verdict !== "accepted" ||
        !sources(note, pinId).some((target) => sameTarget(target, discussion)))
    )
      return json({ error: "Link that discussion first." }, 400);
    await deps.pocs.saveComparison({ noteId: note.id, pinId, versionId, verdict, discussion });
    return json({});
  }
  if (poc && (!ready[0] || ready[0].id !== body.baseId))
    return json({ error: "Check the latest working version first." }, 409);
  if (note.confidential) return json({ error: "Confidential visual notes stay local." }, 403);
  const question = interactionQuestion(body.goal);
  if (question) return json({ error: question }, 400);
  try {
    const draft = makeDraft(note, pins, body, poc);
    if (
      includesPrivateText(
        [body.audience, body.goal, body.unchanged].join(" "),
        await privateDetails(draft, deps.transcripts),
      )
    )
      return json(
        { error: "Remove names, photos, email addresses and direct quotes from the brief." },
        400,
      );
    await deps.openAgents();
    return json(await deps.workshop.fromNote(draft, poc), 202);
  } catch (error) {
    return failure(error);
  }
}
