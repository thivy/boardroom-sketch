import type { PocBrief } from "@app/contracts";
import { LIBRARIES } from "./policy";
import type { SourceLine } from "./source-lines";

export function parseBrief(raw: PocBrief): PocBrief {
  const strings = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);
  const brief: PocBrief = {
    title: raw.title.trim().slice(0, 80),
    audience: raw.audience.trim(),
    does: strings(raw.does),
    mainScreen: raw.mainScreen.trim(),
    assumptions: strings(raw.assumptions),
    look: raw.look.trim(),
  };
  if (!brief.title || brief.does.length === 0 || !brief.mainScreen) {
    throw new Error("The brief was incomplete");
  }
  return brief;
}

const libraryList = LIBRARIES.map(
  (library) =>
    `- ${library.name}. ${library.use}\n${library.urls.map((url) => `  ${url}`).join("\n")}`,
).join("\n");

const describeBrief = (brief: PocBrief) => [
  `Title: ${brief.title}`,
  `For: ${brief.audience}`,
  "What a person can do:",
  ...brief.does.map((item) => `- ${item}`),
  `Main screen: ${brief.mainScreen}`,
  ...(brief.unchanged ? [`Leave unchanged: ${brief.unchanged}`] : []),
  `Look: ${brief.look}`,
  ...(brief.assumptions.length > 0
    ? ["Assumed, because nobody said:", ...brief.assumptions.map((item) => `- ${item}`)]
    : []),
];

const describeLines = (lines: readonly SourceLine[]) => [
  "What people said, with its reference:",
  ...lines.map((line) => `${line.ref}: ${line.text}`),
];

const avoid = (names: readonly string[]) =>
  names.length > 0 ? ["", `Names that must not appear: ${names.join(", ")}`] : [];

export const buildPrompt = (
  brief: PocBrief,
  lines: readonly SourceLine[],
  names: readonly string[],
) =>
  [
    ...describeBrief(brief),
    "",
    ...describeLines(lines),
    ...avoid(names),
    "",
    "Libraries you may load:",
    libraryList,
  ].join("\n");

/** Asks for the whole page again with something changed, so there is never a half-applied edit. */
export const changePrompt = (
  brief: PocBrief,
  lines: readonly SourceLine[],
  names: readonly string[],
  html: string,
  request: string,
) =>
  [
    "Here is a prototype you made. Make the change below and answer with the whole new document. Keep everything else as it is, including the look and every data-ref.",
    "",
    "The change:",
    request,
    "",
    ...describeBrief(brief),
    "",
    ...describeLines(lines),
    ...avoid(names),
    "",
    "Libraries you may load:",
    libraryList,
    "",
    "The prototype now:",
    html,
  ].join("\n");

export const repairPrompt = (html: string | undefined, problems: readonly string[]) =>
  [
    "This prototype has problems. Fix every one of them and answer with the whole corrected document. Change nothing else.",
    "",
    "Problems:",
    ...problems.map((problem) => `- ${problem}`),
    "",
    "Libraries you may load:",
    libraryList,
    "",
    "The prototype:",
    html ?? "(There was no complete document. Write it again from the start.)",
  ].join("\n");
