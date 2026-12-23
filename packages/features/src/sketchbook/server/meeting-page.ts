import {
  headlineOf,
  isInInk,
  isInPencil,
  type GraphNode,
  type GraphQuote,
  type MeetingSummary,
  type OccurrenceTranscript,
} from "@app/contracts";
import { layoutFlow, type FlowLayout } from "../../shared/flow/flow-layout";
import { OUTCOME_LABELS, TYPE_LABELS, buildFlow } from "../../shared/flow/flow-model";
import { SAMPLES, byHand, streamThrough, type Line } from "../../shared/flow/line";
import { PALETTES, pencilOf } from "../../shared/flow/palette";

const WIDTH = 1240;
const palette = PALETTES.light;

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

function pathOf(line: Line): string {
  const at = (index: number) => `${line[index * 2].toFixed(1)} ${line[index * 2 + 1].toFixed(1)}`;
  const points = Array.from({ length: SAMPLES }, (_, index) => at(index));
  return `M${points[0]}L${points.slice(1).join(" ")}`;
}

/** The finished drawing as one picture, readable by a screen reader through its title. */
export function drawFlow(layout: FlowLayout, title: string): string {
  const { columns } = layout;
  const strokes = layout.strokes
    .map((stroke) => {
      const line = byHand(streamThrough(stroke.stops), stroke.id, 2.2);
      const d = pathOf(line);
      if (stroke.outcome === "agreed") {
        return `<path d="${d}" stroke="${palette.ink}" stroke-width="2"/>`;
      }
      if (stroke.outcome === "dropped") {
        return `<path d="${d}" stroke="${palette.graphite}" stroke-width="1.6" opacity=".35" stroke-dasharray="14 7 5 9"/>`;
      }
      const colour =
        stroke.outcome === "contested" ? palette.red : pencilOf(palette, stroke.colour);
      return `<path d="${d}" stroke="${colour}" stroke-width="1.9" filter="url(#pencil)" opacity=".9"/>`;
    })
    .join("");
  const gate = (x: number, { y, height }: { y: number; height: number }) =>
    `<rect x="${x - 3}" y="${y - 3}" width="6" height="${height + 6}" rx="3" fill="#24262e"/>`;
  const label = (x: number, y: number, text: string, anchor = "middle") =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" class="label">${escape(text)}</text>`;
  const items = layout.outcomes.flatMap((group) => [
    `<text x="${columns.items + 16}" y="${group.y + 18}" class="group">${OUTCOME_LABELS[group.outcome]}</text>`,
    ...group.items.map((item) => {
      const kind = item.outcome === "agreed" ? "ink" : `pencil ${item.outcome}`;
      const owner = item.owner ? ` · ${item.owner}` : "";
      return `<text x="${columns.items + 16}" y="${item.y + item.height / 2 + 6}" class="${kind}">${escape(clip(item.title, item.outcome === "agreed" ? 46 : 36))}<tspan class="owner">${escape(owner)}</tspan></text>`;
    }),
  ]);
  return `<svg viewBox="0 0 ${layout.width} ${Math.ceil(layout.height)}" role="img" aria-label="${escape(title)}">
<defs><filter id="pencil" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3" result="grain"/><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -3.2 2.3" result="tooth"/><feComposite in="SourceGraphic" in2="tooth" operator="in"/></filter></defs>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">${strokes}</g>
${layout.speakers.map((speaker) => gate(columns.speakers, speaker) + label(columns.speakers - 14, speaker.y + speaker.height / 2 + 5, clip(speaker.name, 16), "end")).join("")}
${layout.topics.map((topic) => gate(columns.topics, topic) + label(columns.topics, topic.y - 12, clip(topic.title, 24))).join("")}
${layout.types.map((type) => gate(columns.types, type) + label(columns.types, type.y - 12, TYPE_LABELS[type.type])).join("")}
${items.join("\n")}
</svg>`;
}

export type MeetingPageInput = {
  transcript: OccurrenceTranscript;
  nodes: readonly GraphNode[];
  quotes: readonly GraphQuote[];
  summary: MeetingSummary | null;
  /** Leave out to share the outcomes without everything that was said. */
  withTranscript: boolean;
};

const STYLE = `
:root{color-scheme:light}
body{margin:0;background:${palette.paper};color:#24262e;font:16px/1.6 "Instrument Sans","Segoe UI",system-ui,sans-serif}
main{max-width:1240px;margin:0 auto;padding:56px 32px 80px}
h1{font:500 44px/1.1 Newsreader,Georgia,"Times New Roman",serif;letter-spacing:-.015em;margin:0;color:${palette.ink}}
h2{font:500 24px/1.2 Newsreader,Georgia,serif;margin:0 0 10px;color:${palette.ink}}
.when{color:#6b665c;margin:6px 0 0}
.headline{font:500 28px/1.2 Newsreader,Georgia,serif;color:${palette.ink};margin:22px 0 0}
.headline span,.pencil{font-family:Caveat,"Segoe Print","Bradley Hand",cursive}
.headline span{font-size:30px;color:#6b665c}
.summary{font:400 20px/1.5 Newsreader,Georgia,serif;max-width:46em;margin:14px 0 0}
svg{display:block;width:100%;height:auto;margin:28px 0 12px}
svg .label{font:500 13px "Instrument Sans","Segoe UI",sans-serif;fill:#24262e}
svg .group{font:600 12px "Instrument Sans","Segoe UI",sans-serif;fill:#6b665c;letter-spacing:.02em}
svg .ink{font:500 17px Newsreader,Georgia,serif;fill:${palette.ink}}
svg .pencil{font-size:18.5px;fill:#4a463e}
svg .contested{fill:${palette.red}}
svg .dropped{fill:#8d877a;text-decoration:line-through}
svg .owner{font:400 13px "Instrument Sans","Segoe UI",sans-serif;fill:#6b665c;text-decoration:none}
.lists{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:36px;border-top:1px solid ${palette.rule};padding-top:28px}
ul{list-style:none;margin:0;padding:0}
li{margin:0 0 14px}
li b{font-weight:500;font-family:Newsreader,Georgia,serif;font-size:18px;color:${palette.ink}}
li.open b{font:500 22px/1.2 Caveat,"Segoe Print",cursive;color:#4a463e}
li small{display:block;color:#6b665c;font-size:13px}
blockquote{margin:4px 0 0;color:#4a463e;font-size:14px}
details{margin-top:44px;border-top:1px solid ${palette.rule};padding-top:20px}
summary{cursor:pointer;font-weight:600}
dl{display:grid;grid-template-columns:minmax(90px,auto) 1fr;gap:8px 18px;margin:18px 0 0}
dt{font-weight:600;font-size:14px}dd{margin:0}
@media print{details{display:none}main{padding:0}}
`;

/** One meeting as one file to pass on: the drawing, what came of it, and the words behind each outcome. */
export function meetingPage({
  transcript,
  nodes,
  quotes,
  summary,
  withTranscript,
}: MeetingPageInput): string {
  const { occurrence, captions } = transcript;
  const speakers = occurrence.speakers.map(({ key, name }) => ({ key, name }));
  const flow = buildFlow({ nodes, quotes, speakers });
  const layout = layoutFlow(flow, {
    width: WIDTH,
    height: 620,
    solo: occurrence.kind === "thought",
    expanded: new Set(["agreed", "open", "contested", "dropped"]),
  });
  const { ink, pencil } = headlineOf(nodes);
  const day = new Date(occurrence.startedAt).toLocaleString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const said = Map.groupBy(quotes, (quote) => quote.nodeId);
  const entry = (node: GraphNode, open: boolean) => {
    const owner = node.people.find((person) => person.role === "owner")?.speaker;
    const due = node.type === "action" ? node.attrs.dueText : undefined;
    const facts = [owner, due, node.status.replaceAll("_", " ")].filter(Boolean).join(" · ");
    const quote = said.get(node.id)?.at(-1);
    return `<li${open ? ' class="open"' : ""}><b>${escape(node.title)}</b><small>${escape(facts)}</small>${
      quote
        ? `<blockquote>“${escape(quote.quote)}” ${escape(quote.speaker || "Unknown speaker")}</blockquote>`
        : ""
    }</li>`;
  };
  const list = (title: string, chosen: GraphNode[], open = false) =>
    chosen.length > 0
      ? `<section><h2>${title}</h2><ul>${chosen.map((node) => entry(node, open)).join("")}</ul></section>`
      : "";
  const inInk = nodes.filter(isInInk);
  const lists = [
    list(
      "Decided",
      inInk.filter((node) => node.type === "decision"),
    ),
    list(
      "Who is doing what",
      inInk.filter((node) => node.type === "action"),
    ),
    list("Still in pencil", nodes.filter(isInPencil), true),
  ].join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(occurrence.title)}</title><style>${STYLE}</style></head>
<body><main>
<h1>${escape(occurrence.title)}</h1>
<p class="when">${escape(day)}${speakers.length > 0 ? ` · ${escape(speakers.map((speaker) => speaker.name || "Unknown speaker").join(", "))}` : ""}</p>
${flow.items.length > 0 ? `<p class="headline">${ink} in ink, <span>${pencil} still in pencil</span></p>` : ""}
${summary ? `<p class="summary">${escape(summary.text)}</p>` : ""}
${flow.items.length > 0 ? drawFlow(layout, `Who said what in ${occurrence.title}, and where it landed`) : ""}
${lists ? `<div class="lists">${lists}</div>` : ""}
${
  withTranscript
    ? `<details${flow.items.length === 0 ? " open" : ""}><summary>Everything that was said</summary><dl>${captions
        .map(
          (line) =>
            `<dt>${escape(line.speaker || "Unknown speaker")}</dt><dd>${escape(line.text)}</dd>`,
        )
        .join("")}</dl></details>`
    : ""
}
</main></body></html>`;
}
