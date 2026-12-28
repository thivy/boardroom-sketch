import { type Agents, region } from "@app/agents";
import {
  accountKey,
  ModelUnavailableError,
  noteSessions,
  type AccountRef,
  type ActiveAccount,
  type VisualNoteStore,
} from "@app/contracts";
import { z } from "zod";
import { accountProblem } from "@app/features/shared/server/account-problem";
import { json, readJson, rejectNonJson } from "@app/features/shared/server/http";
import { readResult } from "@app/features/visual-notes/server/read-result";

const approval = z.object({
  approved: z.literal(true),
  account: z.string().min(1),
  id: z.string().min(1),
  revision: z.int().positive(),
  photoId: z.string().min(1),
  area: region,
  jpegBase64: z
    .string()
    .max(8_000_000)
    .startsWith("/9j/")
    .refine((value) => z.base64().safeParse(value).success),
});

export async function validPreview(base64: string) {
  const bytes = Buffer.from(base64, "base64");
  // Reject EXIF/XMP, IPTC and comments. Never pass an original through by mistake.
  if ([0xe1, 0xed, 0xfe].some((marker) => bytes.includes(Buffer.from([0xff, marker]))))
    return false;
  const image = await new Bun.Image(bytes).metadata().catch(() => undefined);
  return image?.format === "jpeg" && Math.max(image.width, image.height) <= 2400;
}

export function rejectedBoardSchema(error: unknown) {
  return (
    error instanceof Error &&
    /invalid schema for response_format|output_config\.format\.schema/i.test(error.message)
  );
}

export function createVisualReadHandler(
  store: Pick<VisualNoteStore, "get">,
  active: ActiveAccount,
  agentsFor: (account: AccountRef, occurrenceId: number | null) => Pick<Agents, "readPostIts">,
) {
  return async (request: Request) => {
    const rejected = rejectNonJson(request);
    if (rejected) return rejected;
    const body = approval.safeParse(await readJson(request));
    if (!body.success)
      return json({ error: "Approve a photo preview and account before sending." }, 400);
    const { id, revision, photoId, area, jpegBase64, account } = body.data;
    if (!(await validPreview(jpegBase64)))
      return json({ error: "Prepare a new photo preview without metadata." }, 400);
    try {
      const current = await active.require();
      if (accountKey(current) !== account)
        return json({ error: "Account changed. Check the account and approve again." }, 409);
      const note = await store.get(id);
      if (!note || note.revision !== revision || !note.photos.some((photo) => photo.id === photoId))
        return json({ error: "This note changed. Reopen it to check the photo." }, 409);
      if (note.confidential) return json({ error: "Confidential notes stay local." }, 403);
      const { value } = await agentsFor(
        current,
        noteSessions(note).values().next().value ?? null,
      ).readPostIts({ jpegBase64, masked: true }, request.signal);
      return json(readResult(note, photoId, area, value, jpegBase64));
    } catch (error) {
      if (error instanceof ModelUnavailableError) return json({ error: error.message }, 409);
      if (rejectedBoardSchema(error))
        return json(
          { error: "Copilot rejected the app’s analysis format. Check for an app update." },
          502,
        );
      return (
        accountProblem(error) ??
        json({ error: "Copilot couldn’t read this photo. Retry this image." }, 502)
      );
    }
  };
}
