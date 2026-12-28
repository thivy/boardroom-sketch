import { APPROVED } from "@app/features/pocs/server/policy";

const MIN_CHARS = 1_500;
const MAX_CHARS = 400_000;

/** Things that do not work inside the locked frame, and what to do instead. */
const FORBIDDEN: [RegExp, string][] = [
  [/\bfetch\s*\(/, "It calls fetch. There is no network; keep the sample data in the page."],
  [/\bXMLHttpRequest\b/, "It uses XMLHttpRequest. There is no network."],
  [/\bnew\s+(?:WebSocket|EventSource|Worker|SharedWorker)\b/, "It opens a connection or a worker."],
  [/\bsendBeacon\b/, "It uses sendBeacon. There is no network."],
  [
    /\b(?:localStorage|sessionStorage|indexedDB)\b/,
    "It uses browser storage, which fails in the frame. Keep state in memory.",
  ],
  [/\bdocument\.cookie\b/, "It uses cookies."],
  [/\bserviceWorker\b/, "It uses a service worker."],
  [/\bwindow\.open\s*\(/, "It opens a window. Show things inside the page."],
  [
    /(?<![.\w])(?:alert|confirm|prompt)\s*\(/,
    "It uses alert, confirm or prompt, which are blocked.",
  ],
  [/\bwindow\.(?:parent|top)\b|\bparent\.postMessage\b/, "It reaches outside its frame."],
  [/<\s*(?:iframe|object|embed|base)\b/i, "It uses an iframe, object, embed or base element."],
  [/<form\b[^>]*\baction\s*=/i, "A form has an action. Handle submit in the page."],
  [/\blorem ipsum\b/i, "It has lorem ipsum text."],
  [/\b(?:coming soon|not implemented|under construction)\b/i, "Something says it is not finished."],
];

/** The document in an answer, whatever the model wrote around it. */
export function extractHtml(answer: string): string | undefined {
  const start = answer.search(/<!doctype html|<html[\s>]/i);
  const end = answer.toLowerCase().lastIndexOf("</html>");
  return start === -1 || end === -1 ? undefined : answer.slice(start, end + "</html>".length);
}

/** A policy of the model's own would only get in the way of ours. */
export const withoutOwnPolicy = (html: string) => html.replace(/<meta[^>]*http-equiv[^>]*>/gi, "");

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The names to keep out: full names, and first or last names long enough not to be ordinary words. */
export const namesToAvoid = (speakers: readonly string[]) => [
  ...new Set(
    speakers.flatMap((name) => [name, ...name.split(/\s+/).filter((part) => part.length >= 4)]),
  ),
];

export type PageRules = {
  /** Reference numbers the builder was given. */
  refs: readonly string[];
  /** Who spoke. A page that is passed on must not say who said what. */
  speakers: readonly string[];
};

/** The references a page really uses, in its markup or from its scripts. */
export function refsIn(html: string, known: readonly string[]): string[] {
  const used = new Set([...html.matchAll(/["'`=]([rp]\d+)(?=["'`\s>])/g)].map((match) => match[1]));
  return known.filter((ref) => used.has(ref));
}

/** Reads a finished page and says, in words the builder can act on, everything that is wrong with it. */
export function problemsWith(html: string | undefined, { refs, speakers }: PageRules): string[] {
  if (!html) return ["The answer is not one complete HTML document ending in </html>."];
  const problems: string[] = [];
  if (html.length < MIN_CHARS) problems.push("It is too small to be a working prototype.");
  if (html.length > MAX_CHARS) problems.push("It is too large. Keep it to one focused idea.");
  if (!/<body[\s>]/i.test(html)) problems.push("It has no body element.");

  for (const [pattern, problem] of FORBIDDEN) if (pattern.test(html)) problems.push(problem);

  const loaded = [
    ...html.matchAll(
      /<(?:script|link|img|source|video|audio)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi,
    ),
    ...html.matchAll(/\burl\(\s*["']?([^"')]+)["']?\s*\)/gi),
    ...html.matchAll(/@import\s+["']([^"']+)["']/gi),
    ...html.matchAll(/\b(?:from|import)\s*\(?\s*["'](https?:[^"']+)["']/g),
  ].map((match) => match[1].trim());
  for (const url of new Set(loaded)) {
    if (/^(?:data:|blob:|#|\$\{)/i.test(url) || APPROVED.has(url)) continue;
    problems.push(`It loads ${url.slice(0, 120)}, which is not on the approved list.`);
  }

  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(attributes) || !code.trim()) continue;
    const type = /\btype\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1] ?? "";
    if (type === "module" || (type && !/javascript/i.test(type))) continue;
    try {
      // Only parses it; nothing here ever runs a page's code.
      new Function(code);
    } catch (error) {
      problems.push(`A script does not parse: ${(error as Error).message}`);
    }
  }

  const text = html.replace(/<style\b[\s\S]*?<\/style>/gi, "");
  for (const name of namesToAvoid(speakers)) {
    if (new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, "u").test(text)) {
      problems.push(`It uses the name "${name}" from the meeting. Invent different sample people.`);
    }
  }

  if (refs.length > 0 && refsIn(html, refs).length === 0) {
    problems.push("No part has a data-ref attribute with one of the reference numbers.");
  }
  return problems;
}
