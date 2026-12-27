import { NOTE_CATEGORIES, type VisualNote } from "@app/contracts";
import { boardMark } from "@app/agents";
import { z } from "zod";

const key = z.string().regex(/^[\w-]{1,100}$/);
const text = z.string().max(8000);
const id = z.int().positive();
const rect = {
  x: z.number().min(0),
  y: z.number().min(0),
  w: z.number().positive(),
  h: z.number().positive(),
};
const placed = { ...rect, photoId: key };
const paper = {
  paper: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  angle: z.number().min(-45).max(45).optional(),
};
const target = z.union([
  z.strictObject({ occurrenceId: id }),
  z.strictObject({ occurrenceId: id, sessionId: id, captionId: text.min(1) }),
  z.strictObject({ noteId: key, pinId: key }),
]);
const capture = z.object({
  id: key,
  revision: z.int().nonnegative(),
  createdAt: z.int().nonnegative(),
  title: text.trim().min(1).max(200),
  autoTitle: z.boolean().optional(),
  category: z.enum(NOTE_CATEGORIES),
  date: z.iso.date(),
  tags: z.array(text).max(100),
  confidential: z.boolean(),
  photos: z
    .array(
      z.object({
        id: key,
        width: id,
        height: id,
        analysedAt: z.int().positive().optional(),
        model: z.string().max(256).optional(),
        detection: z.enum(["post-its", "drawing", "none"]).optional(),
        marks: z
          .array(
            boardMark
              .safeExtend({ id: key })
              .refine((m) => (m.type !== "line" && m.type !== "arrow") || m.points.length >= 2),
          )
          .max(1000)
          .optional(),
        caption: text,
        warnings: z.array(z.object({ ...rect, message: text })).max(50),
      }),
    )
    .min(1)
    .max(40),
  pins: z
    .array(
      z.object({
        ...placed,
        ...paper,
        id: key,
        text: text.trim().min(1),
        votes: z.int().nonnegative(),
        state: z.enum(["open", "resolved", "parked"]),
        origin: z.enum(["human", "model"]),
        next: z.array(key),
      }),
    )
    .max(2000),
  links: z.array(z.object({ pinId: key.nullable(), target, dismissed: z.boolean() })),
  insights: z.array(z.object({ text, pinIds: z.array(key), stale: z.boolean() })),
  cards: z.array(
    z.object({ ...placed, ...paper, id: key, pinId: key.nullable(), text, next: z.array(key) }),
  ),
  retired: z.array(z.object(placed)),
});
const original = z
  .base64()
  .max(96_000_000)
  .refine((value) => {
    if (value.length < 16) return false;
    if (value.startsWith("/9j/") || value.startsWith("iVBORw0KGgo")) return true;
    const header = z.base64().safeParse(value.slice(0, 16));
    if (!header.success) return false;
    const signature = atob(header.data);
    return signature.startsWith("RIFF") && signature.endsWith("WEBP");
  }, "Expected a JPEG, PNG or WebP photo");
const jpeg = z.base64().max(2_000_000).startsWith("/9j/");
export const submission = z.object({
  note: capture,
  images: z.array(z.object({ id: key, data: original, thumbnail: jpeg })).max(40),
  account: z.string().min(1).optional(),
});

export function consistent(note: VisualNote, prior: VisualNote | undefined, uploads: string[]) {
  const photos = new Set(note.photos.map((p) => p.id));
  const pins = new Set(note.pins.map((p) => p.id));
  const cards = new Set(note.cards.map((c) => c.id));
  const incoming = new Set(uploads);
  const before = new Set(prior?.photos.map((p) => p.id));
  return (
    photos.size === note.photos.length &&
    pins.size === note.pins.length &&
    cards.size === note.cards.length &&
    note.pins.every((p) => p.next.every((id) => pins.has(id))) &&
    note.insights.every((i) => i.pinIds.length > 0 && i.pinIds.every((id) => pins.has(id))) &&
    incoming.size === uploads.length &&
    uploads.every((id) => photos.has(id) && !before.has(id)) &&
    note.photos.every((p) => before.has(p.id) || incoming.has(p.id)) &&
    note.links.every((link) => !link.pinId || pins.has(link.pinId)) &&
    [...note.pins, ...note.retired].every(
      (p) => photos.has(p.photoId) && p.x + p.w <= 1.00001 && p.y + p.h <= 1.00001,
    ) &&
    note.cards.every(
      (c) =>
        photos.has(c.photoId) &&
        (!c.pinId || pins.has(c.pinId)) &&
        c.next.every((id) => cards.has(id)),
    )
  );
}
