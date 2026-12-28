import {
  captionKey,
  outcomeOf,
  type GraphMoment,
  type GraphNode,
  type GraphQuote,
  type NodeType,
  type Outcome,
} from "@app/contracts";
import { coloursOf } from "@app/features/shared/flow/palette";

/** What can be said about a topic, in the order the flow lists it. People mention systems and vendors, but those have no outcome. */
export const FLOW_TYPES = [
  "proposal",
  "decision",
  "action",
  "question",
  "risk",
  "claim",
  "constraint",
] as const satisfies readonly NodeType[];
export type FlowType = (typeof FLOW_TYPES)[number];

export const TYPE_LABELS: Record<FlowType, string> = {
  proposal: "Proposals",
  decision: "Decisions",
  action: "Actions",
  question: "Questions",
  risk: "Risks",
  claim: "Claims",
  constraint: "Constraints",
};

export const OUTCOME_LABELS: Record<Outcome, string> = {
  agreed: "Agreed",
  open: "Open",
  contested: "Contested",
  dropped: "Dropped",
};

export const UNSORTED = "unsorted";
export const OTHERS = "others";

export type FlowSpeaker = {
  key: string;
  name: string;
  /** Which coloured pencil is theirs: their place in the order people first spoke. */
  colour: number;
};

export type LooseLine = {
  line: string;
  speaker: string;
  colour: number;
  words: number;
  saying: boolean;
  passedOver: boolean;
};

export type FlowTopic = { id: string; title: string; kind: "topic" | "unsorted" | "others" };

export type FlowItem = {
  id: string;
  rootId: string;
  type: FlowType;
  status: string;
  outcome: Outcome;
  title: string;
  topicId: string;
  owner: string | null;
  due: string | null;
  /** A person confirmed or changed it. */
  byHand: boolean;
  /** It was in ink before it was dropped, so the marks stay visible. */
  wasInk: boolean;
  firstSaidAt: number;
};

/** One transcript line supporting one item. A line behind two items is two strokes. */
export type FlowStroke = {
  id: string;
  line: string;
  speaker: string;
  /** The colour of who said it, also when they are grouped with others. */
  colour: number;
  topicId: string;
  itemId: string;
  type: FlowType;
  outcome: Outcome;
  saidAt: number;
};

export type Flow = {
  speakers: FlowSpeaker[];
  topics: FlowTopic[];
  items: FlowItem[];
  strokes: FlowStroke[];
};

export type FlowInput = {
  nodes: readonly GraphNode[];
  quotes: readonly GraphQuote[];
  /** Everybody who spoke, in the order they first did. */
  speakers: readonly { key: string; name: string }[];
  /** For a replay: the flow as it stood then, timed by when things were said. */
  until?: number;
  moments?: readonly GraphMoment[];
  /** People with a line being drawn right now, who are shown even before anything is understood. */
  talking?: readonly string[];
};

const MAX_TOPICS = 7;
const MAX_SPEAKERS = 8;

const isFlowType = (type: NodeType): type is FlowType =>
  (FLOW_TYPES as readonly NodeType[]).includes(type);

/** The status each node had at a moment, from what had been said by then. */
function statusesAt(moments: readonly GraphMoment[], until: number) {
  const statuses = new Map<string, string>();
  for (const moment of moments) {
    if (moment.at <= until || !statuses.has(moment.nodeId)) {
      statuses.set(moment.nodeId, moment.status);
    }
  }
  return statuses;
}

const INK_BEFORE = new Set(["reversed", "superseded"]);

/** Works out who said what, what it was about and where it landed. Nothing here knows how it is drawn. */
export function buildFlow({
  nodes,
  quotes,
  speakers,
  until = Infinity,
  moments = [],
  talking = [],
}: FlowInput): Flow {
  const replaying = until !== Infinity;
  const statuses = replaying ? statusesAt(moments, until) : undefined;
  const heard = quotes.filter((quote) => quote.saidAt <= until);
  const quotesOf = Map.groupBy(heard, (quote) => quote.nodeId);
  const colourOf = coloursOf(speakers);
  const names = new Map(speakers.map((speaker) => [speaker.key, speaker.name]));

  const kept = nodes.filter(
    (node) => isFlowType(node.type) && (!replaying || quotesOf.has(node.id)),
  );
  const lines = (node: GraphNode) =>
    new Map(
      (quotesOf.get(node.id) ?? []).map((quote) => [
        captionKey(quote.sessionId, quote.captionId),
        quote,
      ]),
    );

  // ---- topics: the largest ones, the rest together ----
  const titles = new Map(
    nodes.filter((node) => node.type === "topic").map((node) => [node.id, node.title]),
  );
  const weight = new Map<string, number>();
  for (const node of kept) {
    if (!node.topicId || !titles.has(node.topicId)) continue;
    weight.set(node.topicId, (weight.get(node.topicId) ?? 0) + Math.max(1, lines(node).size));
  }
  const ranked = [...weight].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const shown = new Set(ranked.length > MAX_TOPICS ? ranked.slice(0, MAX_TOPICS - 1) : ranked);
  const placeOf = (node: GraphNode) =>
    !node.topicId || !weight.has(node.topicId)
      ? UNSORTED
      : shown.has(node.topicId)
        ? node.topicId
        : OTHERS;

  // ---- items ----
  const items = kept
    .map((node): FlowItem => {
      const said = [...lines(node).values()].map((quote) => quote.saidAt);
      const status = statuses?.get(node.id) ?? node.status;
      const owner = node.people.find((person) => person.role === "owner");
      const due = node.type === "action" ? (node.attrs.dueText ?? null) : null;
      return {
        id: node.id,
        rootId: node.rootId,
        type: node.type as FlowType,
        status,
        outcome: outcomeOf(status),
        title: node.title,
        topicId: placeOf(node),
        owner: owner?.speaker || null,
        due,
        byHand: node.origin === "human",
        wasInk: INK_BEFORE.has(status),
        firstSaidAt: said.length > 0 ? Math.min(...said) : node.createdAt,
      };
    })
    .sort((a, b) => a.firstSaidAt - b.firstSaidAt);

  // ---- speakers: only those whose words count, the most recent ones when there are many ----
  const keyOf = (quote: GraphQuote) => quote.speakerId || `name:${quote.speaker}`;
  const live = new Set(items.map((item) => item.id));
  const lastSpoke = new Map<string, number>();
  for (const quote of heard) {
    if (!live.has(quote.nodeId)) continue;
    const key = keyOf(quote);
    lastSpoke.set(key, Math.max(lastSpoke.get(key) ?? 0, quote.saidAt));
    if (!names.has(key)) names.set(key, quote.speaker);
    if (!colourOf.has(key)) colourOf.set(key, quote.speaker ? colourOf.size : -1);
  }
  for (const key of talking) lastSpoke.set(key, Infinity);
  const recent = [...lastSpoke].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const seated = new Set(recent.length > MAX_SPEAKERS ? recent.slice(0, MAX_SPEAKERS - 1) : recent);
  const people = [...seated]
    .map((key): FlowSpeaker => ({
      key,
      name: names.get(key) || "Unknown speaker",
      colour: colourOf.get(key) ?? 0,
    }))
    .sort((a, b) => a.colour - b.colour);
  if (seated.size < recent.length) people.push({ key: OTHERS, name: "Others", colour: -1 });

  // ---- strokes ----
  const nodeOf = new Map(kept.map((node) => [node.id, node]));
  const strokes = items.flatMap((item) =>
    [...lines(nodeOf.get(item.id)!)].map(([line, quote]): FlowStroke => {
      const key = keyOf(quote);
      return {
        id: `${item.id}|${line}`,
        line,
        speaker: seated.has(key) ? key : OTHERS,
        colour: colourOf.get(key) ?? 0,
        topicId: item.topicId,
        itemId: item.id,
        type: item.type,
        outcome: item.outcome,
        saidAt: quote.saidAt,
      };
    }),
  );

  // Topics in the order they came up, with the catch-alls at the end.
  const topics: FlowTopic[] = [];
  const add = (topic: FlowTopic) => {
    if (!topics.some((known) => known.id === topic.id)) topics.push(topic);
  };
  for (const { topicId } of items) {
    if (shown.has(topicId)) add({ id: topicId, title: titles.get(topicId)!, kind: "topic" });
  }
  if (items.some((item) => item.topicId === OTHERS)) {
    add({ id: OTHERS, title: "Other topics", kind: "others" });
  }
  if (items.some((item) => item.topicId === UNSORTED)) {
    add({ id: UNSORTED, title: "Unsorted", kind: "unsorted" });
  }

  return { speakers: people, topics, items, strokes };
}
