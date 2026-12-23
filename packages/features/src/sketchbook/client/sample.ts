import type { GraphMoment, GraphNode, GraphQuote, NodeType } from "@app/contracts";

/** Made-up people having a made-up meeting, for looking at the app before recording anything. */
const PEOPLE = {
  dana: { key: "sample:dana", name: "Dana" },
  raj: { key: "sample:raj", name: "Raj" },
  priya: { key: "sample:priya", name: "Priya" },
} as const;
type Who = keyof typeof PEOPLE;

/** Seconds into the meeting, who, and what they said. */
const LINES: [number, Who, string][] = [
  [0, "dana", "Right, the spring launch. I'd like to go on the ninth of March."],
  [9, "raj", "The ninth is tight. Support won't be trained by then."],
  [18, "dana", "What if we trained them the week before, only on returns?"],
  [27, "priya", "That could work. Most calls are about returns anyway."],
  [36, "raj", "Okay, if it's only returns, I can live with that."],
  [44, "dana", "Then it's decided. We launch on the ninth."],
  [55, "raj", "I'll write the release notes by Wednesday."],
  [66, "priya", "What if customers could drag their delivery to another day?"],
  [75, "dana", "I love that. Show me the week and let me drag it."],
  [84, "raj", "Won't that blow the courier budget?"],
  [94, "priya", "Only if they move it the night before. Let's block that."],
  [103, "raj", "Fine, then I'm happy."],
  [112, "dana", "Do we know what the courier charges for a change?"],
  [121, "priya", "Not yet."],
  [129, "dana", "Somebody needs to ask them. And do we still want the paper leaflet?"],
  [139, "priya", "No, nobody reads it. The leaflet goes."],
];

type SampleItem = {
  id: string;
  type: NodeType;
  title: string;
  topic: "launch" | "deliveries";
  owner?: Who;
  due?: string;
  /** Line numbers behind it. */
  lines: number[];
  /** Each status it took on, and the line that caused it. */
  statuses: [number, string][];
};

const ITEMS: SampleItem[] = [
  {
    id: "launch-day",
    type: "decision",
    title: "Launch on 9 March",
    topic: "launch",
    lines: [0, 1, 4, 5],
    statuses: [
      [0, "tentative"],
      [1, "contested"],
      [4, "tentative"],
      [5, "decided"],
    ],
  },
  {
    id: "training",
    type: "proposal",
    title: "Train support on returns first",
    topic: "launch",
    lines: [2, 3],
    statuses: [
      [2, "proposed"],
      [4, "adopted"],
    ],
  },
  {
    id: "notes",
    type: "action",
    title: "Write the release notes",
    topic: "launch",
    owner: "raj",
    due: "Wednesday",
    lines: [6],
    statuses: [[6, "committed"]],
  },
  {
    id: "drag",
    type: "proposal",
    title: "Drag a delivery to another day",
    topic: "deliveries",
    lines: [7, 8, 11],
    statuses: [
      [7, "proposed"],
      [9, "challenged"],
      [11, "adopted"],
    ],
  },
  {
    id: "budget",
    type: "risk",
    title: "It could blow the courier budget",
    topic: "deliveries",
    lines: [9],
    statuses: [
      [9, "raised"],
      [11, "closed"],
    ],
  },
  {
    id: "night-before",
    type: "constraint",
    title: "No changes the night before",
    topic: "deliveries",
    lines: [10],
    statuses: [[10, "confirmed"]],
  },
  {
    id: "charges",
    type: "question",
    title: "What does the courier charge for a change?",
    topic: "deliveries",
    lines: [12, 13],
    statuses: [[12, "open"]],
  },
  {
    id: "ask-courier",
    type: "action",
    title: "Ask the courier about charges",
    topic: "deliveries",
    lines: [14],
    statuses: [[14, "intent"]],
  },
  {
    id: "leaflet",
    type: "proposal",
    title: "Print a paper leaflet",
    topic: "launch",
    lines: [14, 15],
    statuses: [
      [14, "proposed"],
      [15, "rejected"],
    ],
  },
];

const TOPICS = { launch: "The launch", deliveries: "Deliveries" };

/** Ten in the morning, so the times read like a meeting's. */
const START = new Date(2026, 2, 2, 10, 0).getTime();
const at = (line: number) => START + LINES[line][0] * 1_000;

const base = { graphId: 0, origin: "stated", confidence: 1, createdAt: START, updatedAt: START };

export const SAMPLE_SPEAKERS = Object.values(PEOPLE);

export const SAMPLE_LINES = LINES.map(([seconds, who, text], index) => ({
  id: `line-${index}`,
  key: `0:line-${index}`,
  text,
  speaker: PEOPLE[who],
  colour: SAMPLE_SPEAKERS.indexOf(PEOPLE[who]),
  at: START + seconds * 1_000,
}));

export const SAMPLE_NODES = [
  ...Object.entries(TOPICS).map(([id, title]) => ({
    ...base,
    id,
    rootId: id,
    type: "topic",
    title,
    status: "open",
    topicId: null,
    attrs: {},
    people: [],
  })),
  ...ITEMS.map((item) => ({
    ...base,
    id: item.id,
    rootId: item.id,
    type: item.type,
    title: item.title,
    status: item.statuses.at(-1)![1],
    topicId: item.topic,
    attrs: item.due ? { dueText: item.due } : {},
    people: item.owner
      ? [{ speakerId: PEOPLE[item.owner].key, speaker: PEOPLE[item.owner].name, role: "owner" }]
      : [],
  })),
] as unknown as GraphNode[];

export const SAMPLE_QUOTES: GraphQuote[] = ITEMS.flatMap((item) =>
  item.lines.map((line) => ({
    nodeId: item.id,
    sessionId: 0,
    captionId: `line-${line}`,
    quote: LINES[line][2],
    speakerId: PEOPLE[LINES[line][1]].key,
    speaker: PEOPLE[LINES[line][1]].name,
    saidAt: at(line),
  })),
);

export const SAMPLE_MOMENTS: GraphMoment[] = ITEMS.flatMap((item) =>
  item.statuses.map(([line, status]) => ({ nodeId: item.id, status, at: at(line) })),
);
