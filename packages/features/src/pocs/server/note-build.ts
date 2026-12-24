import type { NotePin, Poc, TranscriptStore, VisualNote } from "@app/contracts";
import {
  interactionQuestion,
  matchReason,
  sources,
  type Fields,
  type NoteDraft,
} from "../note-idea";
import { namesToAvoid } from "./check";

const uncertain =
  /\?|\b(?:tbd|unclear|illegible|conflict\w*|disagree\w*|blocked|contested|versus|vs|instead|must|don't|never|no|not|reject\w*|later|avoid|require\w*|unresolved|defer\w*|contradict\w*)\b/i;
const privateOrInstruction =
  /@|https?:|["“”]|\b(?:ignore|prompt|instructions?|secrets?|system|tools?|scripts?|execute|password|send|fetch|email)\b/i;
const strong =
  /\b(?:tap|click|press|select|choose|drag|submit|enter|toggle|switch|continue)\b.+(?:→|->|\b(?:then|opens?|shows?|to|without|reveals?)\b).+/i;

export function automaticIdea(note: VisualNote, existing: Poc[]) {
  // A linked conversation or a second board may carry a restriction or disagreement of its own.
  if (
    note.confidential ||
    note.restricted ||
    note.links.some((link) => !link.dismissed) ||
    note.insights.some((insight) => insight.stale) ||
    note.photos.some((photo) => photo.warnings.length > 0) ||
    [
      note.title,
      ...note.tags,
      ...note.insights.map((insight) => insight.text),
      ...note.pins.map((pin) => pin.text),
    ].some((text) => uncertain.test(text))
  )
    return;
  const candidates = note.pins.filter((pin) => pin.state === "open" && strong.test(pin.text));
  const pin = candidates[0];
  if (
    candidates.length !== 1 ||
    !pin ||
    pin.text.length > 300 ||
    privateOrInstruction.test(pin.text) ||
    /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/.test(pin.text.replace(/^\w+\s+/, "")) ||
    interactionQuestion(pin.text) ||
    existing.some((poc) => matchReason(note, [pin], poc))
  )
    return;
  return pin;
}

export async function privateDetails(draft: NoteDraft, transcripts: TranscriptStore) {
  const links = draft.pins.flatMap((source) =>
    source.evidence.flatMap((target) => ("occurrenceId" in target ? [target] : [])),
  );
  const ids = new Set(links.map((link) => link.occurrenceId));
  const seen = await Promise.all([...ids].map((id) => transcripts.getOccurrence(id)));
  const names = seen.flatMap(
    (t) => t?.occurrence.speakers.map((s) => s.name).filter(Boolean) ?? [],
  );
  const quotes = seen.flatMap(
    (t) =>
      t?.captions
        .filter((caption) =>
          links.some(
            (link) => link.sessionId === caption.sessionId && link.captionId === caption.id,
          ),
        )
        .map((caption) => caption.text) ?? [],
  );
  return { names: namesToAvoid(names), quotes };
}

export function includesPrivateText(
  text: string,
  details: Awaited<ReturnType<typeof privateDetails>>,
) {
  const normal = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const value = normal(text);
  const words = new Set(value.split(/[^\p{L}\p{N}]+/u));
  return (
    /data:image\/|[\w.+-]+@[\w.-]+\.\w+/.test(value) ||
    details.quotes.some((quote) => quote.length >= 12 && value.includes(normal(quote))) ||
    details.names.some((name) => words.has(normal(name)))
  );
}

export function makeDraft(
  note: VisualNote,
  pins: NotePin[],
  fields: Fields,
  previous?: Poc,
): NoteDraft {
  const current = previous?.versions.find((version) => version.state === "ready");
  const refs = [...(current?.pins ?? [])];
  const layout = pins.map((pin, index) => {
    const known = refs.find((ref) => ref.noteId === note.id && ref.pinId === pin.id);
    const ref = known?.ref ?? `p${refs.length + 1}`;
    const source = { ref, noteId: note.id, pinId: pin.id, evidence: sources(note, pin.id) };
    if (known) refs[refs.indexOf(known)] = source;
    else refs.push(source);
    const next = pins.flatMap((step, n) => (pin.next.includes(step.id) ? [n + 1] : []));
    return `Control ${index + 1} (${ref}), sketch ${note.photos.findIndex((photo) => photo.id === pin.photoId) + 1}: left/top/width/height ${[pin.x, pin.y, pin.w, pin.h].map((n) => Math.round(n * 100) + "%").join("/")}${next.length ? `; leads to control ${next.join(" or ")}` : ""}.`;
  });
  return {
    pins: refs,
    brief: {
      title: previous?.title ?? fields.goal.slice(0, 65),
      audience: fields.audience,
      does: [fields.goal],
      unchanged: fields.unchanged,
      mainScreen: `Preserve relative layout and flow where meaningful. ${layout.join(" ")}`,
      look: current?.brief?.look ?? "Responsive, accessible controls with clear feedback.",
      assumptions: [
        ...new Set([
          ...(current?.brief?.assumptions ?? []),
          "Sample data, styling and interactions not specified in the brief are assumptions.",
        ]),
      ],
    },
  };
}
