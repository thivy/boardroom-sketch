import type { Gap, OccurrenceTranscript } from "./transcripts";

export const transcriptTime = (at: number) => new Date(at).toLocaleTimeString("en-GB");
const stamp = (at: number) => new Date(at).toLocaleString("en-GB");

const GAP_TEXT: Record<Gap["kind"], string> = {
  paused: "Recording paused",
  captions_off: "Captions were off",
  lost: "Connection lost",
  asleep: "The computer was asleep",
};

/** The lines and the gaps between them, in the order they happened. */
export function transcriptTimeline({ captions, gaps }: OccurrenceTranscript) {
  const marks = gaps.map((gap) => ({
    at: gap.startedAt,
    text: `${GAP_TEXT[gap.kind]} from ${transcriptTime(gap.startedAt)}${gap.endedAt ? ` to ${transcriptTime(gap.endedAt)}` : ""}`,
    speaker: undefined,
  }));
  const lines = captions.map(({ startedAt, speaker, text }) => ({
    at: startedAt,
    text,
    speaker: speaker || "Unknown speaker",
  }));
  return [...lines, ...marks].sort((a, b) => a.at - b.at);
}

export function transcriptHeading(transcript: OccurrenceTranscript) {
  const { title, startedAt, endedAt } = transcript.occurrence;
  const recorded = `Recorded ${stamp(startedAt)}${endedAt ? ` to ${transcriptTime(endedAt)}` : ""}`;
  return { title, recorded };
}
export function transcriptText(transcript: OccurrenceTranscript) {
  const { title, recorded } = transcriptHeading(transcript);
  const lines = transcriptTimeline(transcript).map(({ at, speaker, text }) =>
    speaker ? `[${transcriptTime(at)}] ${speaker}: ${text}` : `[${transcriptTime(at)}] (${text})`,
  );
  return `${title}\n${recorded}\n\n${lines.join("\n")}\n`;
}
