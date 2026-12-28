import type { NotePin, Poc, TranscriptStore, VisualNote } from "@app/contracts";
import { matchReason, sources, type NoteDraft } from "@app/features/pocs/note-idea";
import { namesToAvoid } from "@app/features/pocs/server/check";

const uncertain =
  /\?|\b(?:tbd|unclear|illegible|conflict\w*|disagree\w*|blocked|contested|versus|vs|instead|must|don't|never|no|not|reject\w*|later|avoid|require\w*|unresolved|defer\w*|contradict\w*)\b/i;
const privateOrInstruction =
  /@|https?:|["“”]|\b(?:ignore|prompt|instructions?|secrets?|system|tools?|scripts?|execute|password|send|fetch|email)\b/i;
const strong =
  /\b(?:tap|click|press|select|choose|drag|submit|enter|toggle|switch|continue|search|filter|compare|upload|show|view)\b.+(?:→|->|\b(?:then|opens?|shows?|to|without|reveals?|by|with)\b).+/is;
const screen =
  /\b(?:dashboard|portal|calculator|prototype|interactive map|booking form|checkout flow|tracker|configurator|visuali[sz]ation)s?\b/i;

export function automaticIdea(note: VisualNote, existing: Poc[]) {
  if (
    note.confidential ||
    note.restricted ||
    note.pins.some((pin) =>
      /\b(?:must|never|reject|blocked|conflict|contradict|disagree)\b/i.test(pin.text),
    ) ||
    note.links.some(
      (link) => !link.dismissed && ("noteId" in link.target || link.target.sessionId !== undefined),
    )
  )
    return;
  const candidates = note.pins.filter(
    (pin) =>
      pin.state === "open" &&
      pin.origin === "model" &&
      pin.text.length <= 300 &&
      !uncertain.test(pin.text) &&
      !privateOrInstruction.test(pin.text) &&
      !/\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/.test(pin.text.replace(/^\w+\s+/, "")) &&
      !note.insights.some((i) => i.stale && i.pinIds.includes(pin.id)),
  );
  const pin =
    candidates.find((p) => strong.test(p.text)) ??
    candidates.find((p) => screen.test(p.text) && p.text.trim().split(/\s+/).length >= 3);
  if (pin && !existing.some((poc) => matchReason(note, [pin], poc))) return pin;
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

export function makeDraft(note: VisualNote, pin: NotePin): NoteDraft {
  return {
    pins: [{ ref: "p1", noteId: note.id, pinId: pin.id, evidence: sources(note, pin.id) }],
    brief: {
      title: pin.text.replace(/\s+/g, " ").slice(0, 65),
      audience: "Someone using this screen",
      does: [pin.text],
      mainScreen:
        'Make the Post-it idea interactive with realistic sample data. Mark its main control with data-ref="p1".',
      look: "Responsive, accessible controls with clear feedback.",
      assumptions: [
        "Sample data, styling and interactions not specified in the brief are assumptions.",
      ],
    },
  };
}
