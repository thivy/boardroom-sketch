import type { Gap, OccurrenceTranscript } from "@app/contracts";

export type ExportFormat = "txt" | "md" | "json";

export const EXPORT_TYPES: Record<ExportFormat, string> = {
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  json: "application/json",
};

export const isExportFormat = (value: string | null): value is ExportFormat =>
  value === "txt" || value === "md" || value === "json";

const time = (at: number) => new Date(at).toLocaleTimeString("en-GB");
const stamp = (at: number) => new Date(at).toLocaleString("en-GB");

const GAP_TEXT: Record<Gap["kind"], string> = {
  paused: "Recording paused",
  captions_off: "Captions were off",
  lost: "Connection lost",
  asleep: "The computer was asleep",
};

/** The lines and the gaps between them, in the order they happened. */
function timeline({ captions, gaps }: OccurrenceTranscript) {
  const marks = gaps.map((gap) => ({
    at: gap.startedAt,
    text: `${GAP_TEXT[gap.kind]} from ${time(gap.startedAt)}${gap.endedAt ? ` to ${time(gap.endedAt)}` : ""}`,
    speaker: undefined,
  }));
  const lines = captions.map(({ startedAt, speaker, text }) => ({
    at: startedAt,
    text,
    speaker: speaker || "Unknown speaker",
  }));
  return [...lines, ...marks].sort((a, b) => a.at - b.at);
}

export function renderTranscript(transcript: OccurrenceTranscript, format: ExportFormat): string {
  if (format === "json") return JSON.stringify(transcript, null, 2);

  const { title, startedAt, endedAt } = transcript.occurrence;
  const recorded = `Recorded ${stamp(startedAt)}${endedAt ? ` to ${time(endedAt)}` : ""}`;
  if (format === "md") {
    const lines = timeline(transcript).map(({ at, speaker, text }) =>
      speaker ? `**${speaker}** (${time(at)}): ${text}` : `*${text}*`,
    );
    return `# ${title}\n\n${recorded}\n\n${lines.join("\n\n")}\n`;
  }

  const lines = timeline(transcript).map(({ at, speaker, text }) =>
    speaker ? `[${time(at)}] ${speaker}: ${text}` : `[${time(at)}] (${text})`,
  );
  return `${title}\n${recorded}\n\n${lines.join("\n")}\n`;
}

/** A file name that is safe on every platform and in a header. */
export function exportFileName(
  { title, startedAt }: { title: string; startedAt: number },
  extension: string,
) {
  const slug = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  const started = new Date(startedAt);
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${started.getFullYear()}-${pad(started.getMonth() + 1)}-${pad(started.getDate())}-${pad(started.getHours())}${pad(started.getMinutes())}`;
  return `${slug || "meeting"}-${date}.${extension}`;
}
