import { noteSessions, type VisualNoteStore } from "@app/contracts";
import { json, queryParam, readJson, rejectNonJson } from "@app/features/shared/server/http";
import { consistent, submission } from "@app/features/visual-notes/server/validation";
import type { createPhotoAnalysis } from "@app/features/visual-notes/server/analysis";
import { z } from "zod";

export { createVisualReadHandler } from "@app/features/visual-notes/server/read";
export { createPhotoAnalysis } from "@app/features/visual-notes/server/analysis";
export { createSceneHandler } from "@app/features/visual-notes/server/scene";

const analyseRequest = z.object({
  id: z.string().min(1),
  photoId: z.string().min(1),
  revision: z.int().positive(),
  account: z.string().min(1),
  approved: z.literal(true),
});

export function createNoteHandlers(
  store: VisualNoteStore,
  analysis: ReturnType<typeof createPhotoAnalysis>,
) {
  return {
    list: async () => json((await store.list()).map(analysis.status)),
    async analyse(request: Request) {
      const rejected = rejectNonJson(request);
      if (rejected) return rejected;
      const body = analyseRequest.safeParse(await readJson(request));
      if (!body.success) return json({ error: "Choose a photo and GitHub account first." }, 400);
      const { id, photoId, revision, account } = body.data;
      const note = await store.get(id);
      if (!note || !note.photos.some((p) => p.id === photoId))
        return json({ error: "Photo not found" }, 404);
      if (note.confidential) return json({ error: "Copilot is disabled for this note." }, 403);
      if (note.revision !== revision)
        return json({ error: "This note changed. Check the photo and try again." }, 409);
      analysis.start(note, [photoId], account);
      return json(analysis.status(note), 202);
    },
    async image(request: Request) {
      const data = await store.image(
        queryParam(request, "id") ?? "",
        queryParam(request, "thumb") === "1",
      );
      if (!data) return json({ error: "Photo not found" }, 404);
      return new Response(new Uint8Array(data), {
        headers: {
          "Content-Type":
            data[0] === 0x89 ? "image/png" : data[0] === 0x52 ? "image/webp" : "image/jpeg",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-origin",
        },
      });
    },
    async save(request: Request) {
      const rejected = rejectNonJson(request);
      if (rejected) return rejected;
      if (Number(request.headers.get("content-length")) > 100_000_000)
        return json({ error: "Add fewer photos at once (100 MB per save)." }, 413);
      const parsed = submission.safeParse(await readJson(request));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return json(
          { error: `Check ${issue.path.join(".") || "the capture"}: ${issue.message}` },
          400,
        );
      }
      const { note, images } = parsed.data;
      const prior = await store.get(note.id);
      if (!prior) note.category = "Sticky notes";
      else if (!prior.autoTitle || prior.title !== note.title) delete note.autoTitle;
      const conflict = () =>
        json({ error: "This note changed or was removed. Reopen it before editing." }, 409);
      if ((prior?.revision ?? 0) !== note.revision) return conflict();
      if (!noteSessions(note).size && (!prior || noteSessions(prior).size)) {
        return json({ error: "Link this visual note to a meeting or thought first." }, 400);
      }
      if (
        !consistent(
          note,
          prior,
          images.map((image) => image.id),
        )
      )
        return json({ error: "Invalid photos or pins." }, 400);
      try {
        const result = await store.save(note, images);
        if (!result) return conflict();
        analysis.start(
          result,
          images.map((image) => image.id),
          parsed.data.account,
        );
        if (
          !images.length &&
          parsed.data.account &&
          result.pins.some(
            (p) => p.origin === "model" && !prior?.pins.some((old) => old.id === p.id),
          )
        )
          analysis.completed(result.id, parsed.data.account);
        return json(analysis.status(result), prior ? 200 : 201);
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes("constraint failed") || error.message.includes("transcript line"))
        ) {
          return json(
            { error: "A linked item has changed. Reopen the note and check the selected sources." },
            409,
          );
        }
        throw error;
      }
    },
    async remove(request: Request) {
      const rejected = rejectNonJson(request);
      if (rejected) return rejected;
      const { id } = await readJson<{ id: string }>(request);
      if (typeof id !== "string" || !(await store.get(id)))
        return json({ error: "Note not found" }, 404);
      await store.remove(id);
      analysis.cancel(id);
      return json({});
    },
  };
}
