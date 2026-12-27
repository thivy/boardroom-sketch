import type { NoteLink, NotePin, Poc, VisualNote } from "@app/contracts";

export type NoteDraft = NonNullable<Poc["draft"]>;

export function sources(note: VisualNote, pinId: string) {
  return note.links
    .filter((link) => !link.dismissed && (!link.pinId || link.pinId === pinId))
    .map((link) => link.target);
}

export function sameTarget(a: NoteLink["target"], b: NoteLink["target"]) {
  return "noteId" in a
    ? "noteId" in b && a.noteId === b.noteId && a.pinId === b.pinId
    : "occurrenceId" in b &&
        a.occurrenceId === b.occurrenceId &&
        a.sessionId === b.sessionId &&
        a.captionId === b.captionId;
}

const generic = new Set([
  "this",
  "that",
  "with",
  "from",
  "when",
  "then",
  "into",
  "click",
  "button",
  "screen",
  "user",
  "show",
  "open",
  "continue",
  "should",
  "customer",
  "prototype",
]);
const words = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((word) => !generic.has(word)),
  );

export function matchReason(note: VisualNote, pins: NotePin[], poc: Poc) {
  const ready = poc.versions.find((version) => version.state === "ready");
  const previous = ready?.pins ?? poc.draft?.pins ?? [];
  if (previous.some((ref) => ref.noteId === note.id && pins.some((pin) => pin.id === ref.pinId)))
    return "This prototype already uses one of these pins.";
  const topic = words(pins.map((pin) => pin.text).join(" "));
  const common = [...words([poc.title, ...(ready?.brief?.does ?? [])].join(" "))].filter((word) =>
    topic.has(word),
  );
  if (common.length) return `Both mention ${common.slice(0, 3).join(", ")}.`;
  return undefined;
}

export const notePath = (noteId: string, pinId: string) =>
  `/notes/${encodeURIComponent(noteId)}?pin=${encodeURIComponent(pinId)}`;
