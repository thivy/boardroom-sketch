import type { TranscriptCue } from "@app/contracts";
import { Unzip, UnzipInflate } from "fflate";

function milliseconds(clock: string) {
  return Math.round(clock.split(":").reduce((sum, n) => sum * 60 + Number(n), 0) * 1000);
}

function clean(text: string) {
  return text
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
    .trim();
}

export function readVtt(text: string): TranscriptCue[] {
  const [header, ...blocks] = text
    .trim()
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/);
  if (!/^WEBVTT(?:\s|$)/.test(header)) throw new Error("Choose a Teams WebVTT transcript.");
  const cues: TranscriptCue[] = [];
  for (const block of blocks) {
    if (/^(NOTE|STYLE|REGION)(\s|$)/.test(block)) continue;
    const lines = block.trim().split("\n");
    if (!lines[0].includes("-->")) lines.shift();
    const time = lines
      .shift()
      ?.match(
        /^((?:\d+:)?[0-5]\d:[0-5]\d\.\d{3})\s+-->\s+((?:\d+:)?[0-5]\d:[0-5]\d\.\d{3})(?:\s|$)/,
      );
    if (!time) throw new Error("A WebVTT cue has an invalid timestamp.");
    const start = milliseconds(time[1]),
      end = milliseconds(time[2]);
    const body = lines.join(" ");
    for (const part of body.split(/(?=<v(?:\.[^\s>]+)*\s+)/i)) {
      const speaker = part.match(/^<v(?:\.[^\s>]+)*\s+([^>]+)>/i)?.[1];
      const words = clean(part);
      if (words)
        cues.push({
          start,
          end,
          speaker: speaker ? clean(speaker) : "Unknown speaker",
          text: words,
        });
    }
  }
  return cues;
}

// Read only the main Word document, limiting expanded data independently of the archive size.
function documentXml(bytes: Uint8Array) {
  const limit = 16 * 1024 * 1024;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    xml = "",
    complete = false;
  const zip = new Unzip((file) => {
    if (file.name !== "word/document.xml") return;
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > limit) throw new Error("The Word transcript exceeds 16 MB when expanded.");
      xml += decoder.decode(chunk, { stream: !final });
      complete = final;
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length && !complete; i += 8192)
    zip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
  if (!complete || /<!DOCTYPE/i.test(xml))
    throw new Error("Cannot read this Word document. Try the Teams .vtt export.");
  return xml;
}

export function readWord(bytes: Uint8Array): TranscriptCue[] {
  const doc = new DOMParser().parseFromString(documentXml(bytes), "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("The Word document is damaged.");
  const cues: TranscriptCue[] = [];
  const lines: string[] = [];
  for (const p of doc.getElementsByTagNameNS("*", "p")) {
    let line = "";
    for (const node of p.getElementsByTagName("*")) {
      if (node.localName === "t") line += node.textContent;
      if (node.localName === "tab") line += " ";
      if (node.localName === "br") line += "\n";
    }
    for (const part of line.split("\n")) if (part.trim()) lines.push(part.trim());
  }
  let current: TranscriptCue | undefined;
  for (const line of lines) {
    if (/\b(?:started|stopped) transcription\s*$/i.test(line)) {
      current = undefined;
      continue;
    }
    const heading = line.match(/^(.{1,512}?)\s+((?:\d+:)?\d{1,2}:[0-5]\d)$/);
    if (heading) {
      const start = milliseconds(heading[2]);
      if (current) current.end = start;
      current = { speaker: heading[1].trim(), start, end: start, text: "" };
      cues.push(current);
    } else if (current) current.text = current.text ? `${current.text} ${line}` : line;
  }
  if (cues.some((c) => !c.text))
    throw new Error("Some Word entries have no speech. Try the .vtt export.");
  return cues;
}

export async function parseTeamsFile(file: File) {
  if (!file.size || file.size > 8 * 1024 * 1024)
    throw new Error("Choose a non-empty transcript up to 8 MB.");
  if (!/\.(vtt|docx)$/i.test(file.name)) throw new Error("Choose a Teams .vtt or .docx export.");
  const cues = /\.vtt$/i.test(file.name)
    ? readVtt(await file.text())
    : readWord(new Uint8Array(await file.arrayBuffer()));
  if (!cues.length)
    throw new Error("No timestamped speech found. Try downloading the .vtt transcript from Teams.");
  return {
    title:
      file.name
        .replace(/\.(vtt|docx)$/i, "")
        .trim()
        .slice(0, 200) || "Teams transcript",
    cues,
  };
}
