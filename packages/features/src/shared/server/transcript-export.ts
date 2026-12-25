import {
  transcriptText,
  transcriptHeading,
  transcriptTimeline,
  transcriptTime,
  type OccurrenceTranscript,
} from "@app/contracts";

export type ExportFormat = "txt" | "md" | "json";

export const EXPORT_TYPES: Record<ExportFormat, string> = {
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  json: "application/json",
};

export const isExportFormat = (value: string | null): value is ExportFormat =>
  value === "txt" || value === "md" || value === "json";

export function renderTranscript(transcript: OccurrenceTranscript, format: ExportFormat): string {
  if (format === "json") return JSON.stringify(transcript, null, 2);
  if (format === "txt") return transcriptText(transcript);
  const { title, recorded } = transcriptHeading(transcript);
  const lines = transcriptTimeline(transcript).map(({ at, speaker, text }) =>
    speaker ? `**${speaker}** (${transcriptTime(at)}): ${text}` : `*${text}*`,
  );
  return `# ${title}\n\n${recorded}\n\n${lines.join("\n\n")}\n`;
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
