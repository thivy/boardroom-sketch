import type { PocBrief } from "@app/contracts";
import { LIBRARIES } from "./policy";
import type { SourceLine } from "./source-lines";

const text = { type: "string" } as const;
const list = { type: "array", items: text } as const;

// ---- is an idea worth showing? ----

export const JUDGE_INSTRUCTIONS = `You decide which ideas from a meeting are worth turning into a small clickable prototype that people can try in a browser. Most meetings have none, and "no" is the usual answer.

strong: you could show it on a screen, there is something to click, drag, type or explore, there is enough detail for a first version, and other people built on it or somebody asked to see it.
possible: it could be shown on a screen, but it is thin or nobody has picked it up yet.
no: it is about people, budget, policy, dates or process; it is a document or a decision; it is one vague sentence; it was a joke; it was turned down.

For each idea give:
- verdict
- why: one short sentence for the people in the meeting that says what earned it, naming who built on it, such as "Dana and Raj kept adding to this". Never compare or score people.
- sameAs: the id of a prototype in the list that already shows this idea, or null.
Answer with JSON only.`;

export const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: text,
          verdict: { type: "string", enum: ["strong", "possible", "no"] },
          why: text,
          sameAs: { type: ["string", "null"] },
        },
        required: ["id", "verdict", "why", "sameAs"],
        additionalProperties: false,
      },
    },
  },
  required: ["ideas"],
  additionalProperties: false,
};

// ---- what to build ----

export const BRIEF_INSTRUCTIONS = `You turn an idea from a meeting into a short brief for a small interactive prototype. Use what people actually said, improvements and worries included; the later version of an idea wins. Where nobody said, choose something sensible and list it under assumptions.

- title: two to five words, the thing itself ("Drag-to-reschedule calendar"), not the meeting.
- audience: who would use it.
- does: three to five things a person can do in it, each a short phrase starting with a verb. The first is the heart of the idea.
- mainScreen: what is on the one screen it opens on, in two or three sentences. It shows the idea itself, never a landing page about it.
- assumptions: what was made up.
- look: a sentence on how it should look and feel, that suits this subject and no other: its colours, type and mood.
Never name anybody from the meeting. Answer with JSON only.`;

export const BRIEF_SCHEMA = {
  type: "object",
  properties: {
    title: text,
    audience: text,
    does: list,
    mainScreen: text,
    assumptions: list,
    look: text,
  },
  required: ["title", "audience", "does", "mainScreen", "assumptions", "look"],
  additionalProperties: false,
};

export function parseBrief(value: unknown): PocBrief {
  const raw = (value ?? {}) as Record<string, unknown>;
  const str = (item: unknown) => (typeof item === "string" ? item.trim() : "");
  const strings = (item: unknown) => (Array.isArray(item) ? item.map(str).filter(Boolean) : []);
  const brief: PocBrief = {
    title: str(raw.title).slice(0, 80),
    audience: str(raw.audience),
    does: strings(raw.does),
    mainScreen: str(raw.mainScreen),
    assumptions: strings(raw.assumptions),
    look: str(raw.look),
  };
  if (!brief.title || brief.does.length === 0 || !brief.mainScreen) {
    throw new Error("The brief was incomplete");
  }
  return brief;
}

// ---- building it ----

export const BUILD_INSTRUCTIONS = `You are a product designer who codes. You make one small web page that brings one idea to life, good enough that people in a meeting stop talking and want to try it.

Answer with one complete HTML document and nothing else: it starts with <!doctype html> and ends with </html>. All CSS and JavaScript is inside it.

What makes it good:
- It opens on the idea itself, already alive with believable sample data. No landing page, no introduction, no sign-in, no tour.
- Everything on screen works. No dead buttons or links, no placeholders, nothing that says it will come later. If you cannot make something work, leave it out.
- Direct manipulation where the idea calls for it. Dragging uses pointer events, so it works with a mouse and with touch, has a keyboard alternative, and shows where the thing will land.
- Instant feedback and smooth, short motion. Respect prefers-reduced-motion.
- Real states: empty, full, just changed, and undo where a person could regret something.
- It suits its subject. Choose colours, type and spacing for this idea and its audience. Avoid the look of a generic dashboard: no purple gradients, no rows of identical cards, no emoji as icons (draw small inline SVGs).
- It fits a laptop screen without scrolling where it can, and still works at 380 pixels wide.
- Good contrast, visible focus, and labels on every control.

Rules that cannot be bent:
- There is no network, no storage and no way out of the page. Never use fetch, XMLHttpRequest, WebSocket, localStorage, sessionStorage, indexedDB, cookies, alert, confirm, prompt, window.open, iframes or form actions. Keep state in memory.
- Load libraries only from the list you are given, with exactly those addresses, and only if you need them. Plain JavaScript is often best. Pictures are inline SVG, CSS or canvas.
- Use the meeting's words for features and labels, but never the names of people in it, and never a quotation. Invent sample people with other names.
- Parts of the page that come from something somebody said carry data-ref="rN" on their outermost element, with the number of the line that asked for it. Use the references you are given and no others. Label every part you can this way. Never show the numbers.

Write it carefully enough to work the first time. Keep it under 600 lines.`;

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

// ---- listening while one is presented ----

export const LISTEN_INSTRUCTIONS = `A prototype is on screen in a meeting and people are reacting to it. Pick out what they would like changed in it. Only things that would change the prototype itself: something to add, move, remove, reword or make behave differently. Leave out praise, jokes, side talk, questions about the business, and anything already in the list.
For each, give text: the change in two to six plain words ("Bigger dates", "Let me undo"), and line: the label of the line it came from, such as "c2". None is the usual answer. Answer with JSON only.`;

export const LISTEN_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: { text, line: text },
        required: ["text", "line"],
        additionalProperties: false,
      },
    },
  },
  required: ["suggestions"],
  additionalProperties: false,
};
