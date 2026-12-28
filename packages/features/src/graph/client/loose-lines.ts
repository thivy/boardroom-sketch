import { captionKey, speakerKey, type GraphQuote, type OccurrenceCaption } from "@app/contracts";
import type { LooseLine } from "@app/features/shared/flow/flow-model";
import { coloursOf } from "@app/features/shared/flow/palette";

const LIVE_LINES = 34;
/** A line nobody made anything of in this long is small talk, and its pencil has faded. */
const LOOSE_MS = 150_000;
const WHOLE_MEETING_LINES = 150;

export type LooseInput = {
  captions: readonly OccurrenceCaption[];
  speakers: readonly { key: string; name: string }[];
  quotes: readonly Pick<GraphQuote, "sessionId" | "captionId">[];
  /** Lines the live graph has read; one that is not quoted held nothing. */
  read: readonly string[];
  /** Lines being said right now. */
  saying: ReadonlySet<string>;
  /** Everything there is, for a meeting nobody has asked the app to understand. */
  whole: boolean;
};

/** The lines that are still loose: said, but not understood yet. */
export function looseLines({
  captions,
  speakers,
  quotes,
  read,
  saying,
  whole,
}: LooseInput): LooseLine[] {
  const understood = new Set(quotes.map((quote) => captionKey(quote.sessionId, quote.captionId)));
  const passed = new Set(read);
  const colours = coloursOf(speakers);
  const since = whole ? 0 : (captions.at(-1)?.startedAt ?? 0) - LOOSE_MS;
  const loose = captions.filter(
    (caption) =>
      caption.startedAt >= since && !understood.has(captionKey(caption.sessionId, caption.id)),
  );
  return loose.slice(whole ? -WHOLE_MEETING_LINES : -LIVE_LINES).map((caption): LooseLine => {
    const line = captionKey(caption.sessionId, caption.id);
    const speaker = speakerKey(caption);
    return {
      line,
      speaker,
      colour: colours.get(speaker) ?? 0,
      words: caption.text.split(/\s+/).length,
      saying: saying.has(line),
      passedOver: passed.has(line),
    };
  });
}
