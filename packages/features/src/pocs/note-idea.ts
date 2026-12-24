import type { NoteLink, NotePin, Poc, PocStore, VisualNote } from "@app/contracts";

export type NoteOptions = Awaited<ReturnType<PocStore["noteOptions"]>>;
export type Comparison = NoteOptions["comparisons"][number];
export type NoteDraft = NonNullable<Poc["draft"]>;
export type Fields = {
  audience: string;
  goal: string;
  unchanged: string;
};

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
  if (
    pins.some((pin) =>
      sources(note, pin.id).some(
        (target) => "occurrenceId" in target && target.occurrenceId === poc.occurrenceId,
      ),
    )
  )
    return "This prototype comes from a linked conversation.";
  const topic = words(`${note.title} ${pins.map((pin) => pin.text).join(" ")}`);
  const common = [...words([poc.title, ...(ready?.brief?.does ?? [])].join(" "))].filter((word) =>
    topic.has(word),
  );
  if (common.length) return `Both mention ${common.slice(0, 3).join(", ")}.`;
  return undefined;
}

export function interactionQuestion(goal: string) {
  const text = goal.trim();
  if (
    text.split(/\s+/).length < 2 ||
    text.endsWith("?") ||
    /\bto$/i.test(text) ||
    !/\b(?:tap|click|press|select|choose|enter|type|add|change|rename|drag|drop|search|filter|sort|remove|edit|save|move|continue|checkout|check out|submit|book|pay|create|upload|open|toggle|switch|compare|view|show|start|complete|send|return|undo|allow|skip)\b/i.test(
      text,
    )
  )
    return "What should someone do, and what should happen next?";
  if (
    /^(?:tap|click|press|select|choose)\s+[^.,;:→]+$/i.test(text) &&
    !/\b(?:to|then|shows?|opens?|without|reveals?)\b|->/i.test(text)
  )
    return `What should happen after “${text}”?`;
  return undefined;
}

export function proposedGoal(pins: NotePin[]) {
  return pins
    .map((pin) => pin.text.trim())
    .filter(Boolean)
    .join(" → ")
    .slice(0, 1000);
}

export const notePath = (noteId: string, pinId: string) =>
  `/notes/${encodeURIComponent(noteId)}?pin=${encodeURIComponent(pinId)}`;
