import type { PocBrief } from "@app/contracts";
type SourceLine = { ref: string; text: string };
export type Libraries = readonly { name: string; use: string; urls: readonly string[] }[];
type Draft = { brief: PocBrief; lines: readonly SourceLine[]; names: readonly string[] };
export type BuildTask =
  | ({ kind: "build" } & Draft)
  | ({ kind: "revise"; html: string; request: string } & Draft)
  | { kind: "repair"; html: string | undefined; problems: readonly string[] };

const libraryList = (libraries: Libraries) =>
  libraries
    .map(
      (library) =>
        `- ${library.name}. ${library.use}\n${library.urls.map((url) => `  ${url}`).join("\n")}`,
    )
    .join("\n");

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

const buildPrompt = (
  libraries: Libraries,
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
    libraryList(libraries),
  ].join("\n");

/** Asks for the whole page again with something changed, so there is never a half-applied edit. */
const changePrompt = (
  libraries: Libraries,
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
    libraryList(libraries),
    "",
    "The prototype now:",
    html,
  ].join("\n");

const repairPrompt = (
  libraries: Libraries,
  html: string | undefined,
  problems: readonly string[],
) =>
  [
    "This prototype has problems. Fix every one of them and answer with the whole corrected document. Change nothing else.",
    "",
    "Problems:",
    ...problems.map((problem) => `- ${problem}`),
    "",
    "Libraries you may load:",
    libraryList(libraries),
    "",
    "The prototype:",
    html ?? "(There was no complete document. Write it again from the start.)",
  ].join("\n");

export function demoPrompt(task: BuildTask, libraries: Libraries) {
  switch (task.kind) {
    case "build":
      return buildPrompt(libraries, task.brief, task.lines, task.names);
    case "revise":
      return changePrompt(libraries, task.brief, task.lines, task.names, task.html, task.request);
    case "repair":
      return repairPrompt(libraries, task.html, task.problems);
  }
}
