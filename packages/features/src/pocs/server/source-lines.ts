import {
  captionKey,
  type GraphQuote,
  type OccurrenceCaption,
  type PocReference,
} from "@app/contracts";

/** A transcript line as a builder sees it: a number and the words, never who said them. */
export type SourceLine = PocReference & { text: string };

/** Lines on either side of a quote that are read with it: ideas are improved in the minute after. */
const BEFORE = 3;
const AFTER = 14;
const MAX_LINES = 60;

/** The lines around an idea, in order, so what people added to it is not missed. */
export function linesAround(
  captions: readonly OccurrenceCaption[],
  quotes: readonly GraphQuote[],
): OccurrenceCaption[] {
  const wanted = new Set(quotes.map((quote) => captionKey(quote.sessionId, quote.captionId)));
  const near = new Set<number>();
  captions.forEach((caption, index) => {
    if (!wanted.has(captionKey(caption.sessionId, caption.id))) return;
    for (let at = index - BEFORE; at <= index + AFTER; at++) if (captions[at]) near.add(at);
  });
  return [...near]
    .sort((a, b) => a - b)
    .slice(0, MAX_LINES)
    .map((index) => captions[index]);
}

/** Numbers lines for a builder, going on from references a prototype already has. */
export function numberLines(
  captions: readonly OccurrenceCaption[],
  known: readonly PocReference[] = [],
): SourceLine[] {
  const byLine = new Map(
    known.map((item) => [captionKey(item.sessionId, item.captionId), item.ref]),
  );
  let next = Math.max(0, ...known.map((item) => Number(item.ref.slice(1)) || 0)) + 1;
  return captions.map((caption) => ({
    ref: byLine.get(captionKey(caption.sessionId, caption.id)) ?? `r${next++}`,
    sessionId: caption.sessionId,
    captionId: caption.id,
    text: caption.text,
  }));
}
