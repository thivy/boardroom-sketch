import {
  EDGE_RULES,
  EDGE_TYPES,
  INITIAL_STATUSES,
  NODE_TRANSITIONS,
  NODE_TYPES,
  PERSON_ROLES,
  PERSON_ROLE_NAMES,
  type GraphNode,
  type MeetingGraph,
  type PersonRef,
  type RemovedNode,
} from "@app/contracts";
import {
  candidatesFor,
  createAliases,
  describeEdge,
  describeNode,
  neighbourhood,
  openThreads,
  topicsOf,
  withinBudget,
  type Aliases,
} from "./context";
import type { Turn } from "./turns";

/** About 2,500 tokens of graph context: what the model may link to. */
const CONTEXT_BUDGET_CHARS = 10_000;
/** The newest items are always shown, because people mostly go on with what was just said. */
const RECENT_NODES = 10;
const PREVIOUS_TURN_CHARS = 6_000;

const text = { type: "string" } as const;
const number = { type: "number" } as const;
const oneOf = (values: readonly string[]) => ({ type: "string", enum: [...values] }) as const;
const orNull = (schema: { type: string; enum?: readonly string[] }) => ({
  ...schema,
  type: [schema.type, "null"],
  ...(schema.enum ? { enum: [...schema.enum, null] } : {}),
});

/** Each quote names a line and gives the words on it. At least one is needed; the code checks that. */
const evidence = {
  type: "array",
  items: {
    type: "object",
    properties: { line: text, quote: text },
    required: ["line", "quote"],
    additionalProperties: false,
  },
} as const;

/**
 * One kind of change. Every property is listed as required and the optional ones may be null, which
 * is what strict structured-output modes ask for; `str` reads a null as "not given".
 */
const change = (
  op: string,
  needed: Record<string, object>,
  optional: Record<string, { type: string; enum?: readonly string[] }> = {},
) => {
  const properties = {
    op: oneOf([op]),
    ...needed,
    ...Object.fromEntries(Object.entries(optional).map(([name, schema]) => [name, orNull(schema)])),
    evidence,
  };
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
};

const CHANGES = {
  add_node: change(
    "add_node",
    { ref: text, nodeType: oneOf(NODE_TYPES), title: text },
    { status: text, topic: text, due: text, confidence: number },
  ),
  add_edge: change(
    "add_edge",
    { edgeType: oneOf(EDGE_TYPES), from: text, to: text },
    { confidence: number, because: text },
  ),
  set_status: change("set_status", { target: text, status: text }, { because: text }),
  update_node: change("update_node", { target: text }, { title: text, due: text, topic: text }),
  link_person: change("link_person", {
    target: text,
    person: text,
    role: oneOf(PERSON_ROLE_NAMES),
  }),
  add_evidence: change("add_evidence", { target: text }),
  set_topic: change("set_topic", { target: text, topic: text }),
  merge: change("merge", { keep: text, drop: text, because: text }),
} as const;
export type ChangeKind = keyof typeof CHANGES;

/** The answer's shape: a list of changes, of the kinds a step may make, and anything else it is asked for. */
export const changesSchema = (kinds: readonly ChangeKind[], more: Record<string, object> = {}) => ({
  type: "object",
  properties: {
    changes: { type: "array", items: { anyOf: kinds.map((kind) => CHANGES[kind]) } },
    ...more,
  },
  required: ["changes", ...Object.keys(more)],
  additionalProperties: false,
});

export const EXTRACT_SCHEMA = changesSchema([
  "add_node",
  "add_edge",
  "set_status",
  "update_node",
  "link_person",
  "add_evidence",
]);

/** The vocabulary as the prompt states it, written from the same constants the store enforces. */
export function vocabulary(): string {
  const statuses = NODE_TYPES.map((type) => {
    const moves = Object.entries(NODE_TRANSITIONS[type] as Record<string, readonly string[]>)
      .filter(([, to]) => to.length > 0)
      .map(([from, to]) => `${from} to ${to.join(" or ")}`)
      .join("; ");
    return `- ${type}: starts as ${INITIAL_STATUSES[type].join(" or ")}${moves && `. Moves: ${moves}`}`;
  });
  const edges = EDGE_TYPES.filter((type) => type !== "about").map((type) => {
    const rule = EDGE_RULES[type];
    return `- ${type}${rule.symmetric ? " (two-way)" : ""}: ${rule.from.join("|")} to ${rule.to.join("|")}`;
  });
  const roles = PERSON_ROLE_NAMES.map(
    (role) => `- ${role}: ${role === "mentioned" ? "any node" : PERSON_ROLES[role].join("|")}`,
  );
  return [
    "Node types and statuses:",
    ...statuses,
    "",
    "Edge types:",
    ...edges,
    "",
    "Roles a person can have on a node:",
    ...roles,
  ].join("\n");
}

export const TOPIC_RULES = `Topics are what the conversation is about, in two to four plain words: "Launch date", "Vendor contract", "Hiring".
- Give every item a topic. Look at the topics already there first and reuse one whenever the item belongs to that subject, even when the words differ ("ship it on the ninth" belongs to "Launch date").
- In "topic" give the alias of a listed topic, or a ref you defined, or the words of a new topic.
- Create a topic only when nothing listed fits. Keep topics few and broad: a whole meeting has about three to seven. Never make one that holds a single detail, and never two for one subject.`;

export const STATUS_RULES = `Statuses move as people react. Report the move on the item that was already there; do not make a second item for the reaction.
- The group settles something: add a decision for it, even when it settles a proposal that is already there, and set_status that proposal to adopted. "Agreed" from others is evidence for the same decision.
- A decision is changed: set_status the old decision to reversed and add the new decision.
- Somebody objects to or doubts a proposal, decision or claim: set_status challenged (contested for a claim), quoting the objection, and link_person challenged_by for who objected.
- Somebody answers a question: set_status answered, and link_person answered_by for who answered.
- Somebody says they will do an action ("I'll take that", "leave it with me"): link_person owner for them, then set_status committed. Being asked is only requested.
- An idea is turned down or its owner gives it up: rejected or withdrawn. A task is no longer needed: dropped.`;

export const EXTRACT_INSTRUCTIONS = `You turn what was said in a live meeting into changes to a knowledge graph. You report only what was said. You never decide what something means or add a connection nobody stated. Answer with JSON only: {"changes": [...]}. An empty list is a good answer when nothing was worth recording.

${vocabulary()}

Each change has "op" and "evidence". The other fields depend on the op:
- add_node: ref (a new name such as "$a"), nodeType, title (short and specific), status (optional), topic (the alias, ref or words of a topic), due (when it is due, as said, optional).
- add_edge: edgeType, from, to (aliases such as n3, or refs).
- set_status: target, status.
- update_node: target, and title, due and/or topic.
- link_person: target, person (such as s1), role.
- add_evidence: target. Use it when a turn only adds support for a node that exists.

Evidence is a list of {line, quote}: the line label (such as c3) and the speaker's own words from that one line, word for word and in order, at least three words. A change whose quote is not on that line is thrown away.

${TOPIC_RULES}

${STATUS_RULES}

Rules:
- Prefer an existing node (n1, n2...) to a new one. Create a node only when nothing listed fits.
- Refer to existing nodes by their alias and to people by their label. Never invent ids or refs: a ref must be defined by an add_node earlier in your answer.
- A decision is decided only when the speaker marks it ("so, decision", "we've decided", "agreed, let's go with"). Otherwise it is tentative.
- Link the person who takes an action with role owner. An action nobody takes on has no owner.
- One sentence can hold several items. "Let's launch in March, but I'm worried about cost" is a proposal and a risk.
- Do not use contradicts: spotting contradictions is someone else's job.
- Quote the speaker who said it. Do not report what you think follows.
- Never put back something listed as removed by a person.

Example. People: s1 Dana, s2 Raj, s3 Priya. Already in the graph: n1 topic/active "Release notes", n2 action/requested "Write the release notes" topic:n1. Turns:
[c1] Dana: Right, so decision: we ship the beta on the ninth.
[c2] Priya: Hmm, the ninth is a public holiday though.
[c3] Raj: And I'll write the notes by Wednesday.
Answer:
{"changes": [
{"op": "add_node", "ref": "$t", "nodeType": "topic", "title": "Beta launch date", "evidence": [{"line": "c1", "quote": "we ship the beta on the ninth"}]},
{"op": "add_node", "ref": "$a", "nodeType": "decision", "title": "Ship the beta on the ninth", "status": "decided", "topic": "$t", "evidence": [{"line": "c1", "quote": "so decision: we ship the beta on the ninth"}]},
{"op": "link_person", "target": "$a", "person": "s1", "role": "decided_by", "evidence": [{"line": "c1", "quote": "we ship the beta on the ninth"}]},
{"op": "link_person", "target": "$a", "person": "s3", "role": "challenged_by", "evidence": [{"line": "c2", "quote": "the ninth is a public holiday"}]},
{"op": "set_status", "target": "$a", "status": "challenged", "evidence": [{"line": "c2", "quote": "the ninth is a public holiday"}]},
{"op": "link_person", "target": "n2", "person": "s2", "role": "owner", "evidence": [{"line": "c3", "quote": "I'll write the notes by Wednesday"}]},
{"op": "set_status", "target": "n2", "status": "committed", "evidence": [{"line": "c3", "quote": "I'll write the notes by Wednesday"}]},
{"op": "update_node", "target": "n2", "due": "Wednesday", "evidence": [{"line": "c3", "quote": "write the notes by Wednesday"}]}
]}`;

export type LabelledLine = {
  sessionId: number;
  captionId: string;
  text: string;
  speaker: PersonRef;
};

export type Labels = {
  /** Caption lines by label (`c1`...). */
  lines: Map<string, LabelledLine>;
  /** People by label (`s1`...). */
  people: Map<string, PersonRef>;
  aliases: Aliases;
};

export type ExtractContext = {
  prompt: string;
  labels: Labels;
};

/** The turns as a prompt lists them, with a label on every line and person. */
export function labelTurns(turns: Turn[], aliases: Aliases) {
  const labels: Labels = { lines: new Map(), people: new Map(), aliases };
  const known = new Map<string, string>();
  const text = turns.flatMap((turn) => {
    const person = { speakerId: turn.speakerId, speaker: turn.speaker };
    const key = turn.speakerId || `name:${turn.speaker}`;
    if (!known.has(key)) {
      const label = `s${known.size + 1}`;
      known.set(key, label);
      labels.people.set(label, person);
    }
    return turn.lines.map((line) => {
      const label = `c${labels.lines.size + 1}`;
      labels.lines.set(label, {
        sessionId: turn.sessionId,
        captionId: line.id,
        text: line.text,
        speaker: person,
      });
      return `[${label}] ${turn.speaker || "Someone"}: ${line.text.trim()}`;
    });
  });
  const people = [...labels.people].map(
    ([label, person]) => `${label} ${person.speaker || "Someone"}`,
  );
  return { labels, text, people };
}

export const orNone = (lines: string[]) => (lines.length > 0 ? lines : ["(none)"]);

export const describeRemoved = (removed: readonly RemovedNode[]) =>
  removed.map((item) => `${item.type} "${item.title}"`);

/** The prompt for a batch of turns, and the labels needed to read the answer. */
export function extractContext(
  turns: Turn[],
  graph: MeetingGraph,
  touches: string[],
  removed: readonly RemovedNode[] = [],
  before: Turn[] = [],
): ExtractContext {
  const aliases = createAliases();
  const previous = before.filter((turn) => turn.lines.length > 0).slice(-2);
  const { labels, text, people } = labelTurns([...previous, ...turns], aliases);
  const previousLines = previous.reduce((sum, turn) => sum + turn.lines.length, 0);
  const earlierLines = withinBudget(text.slice(0, previousLines), PREVIOUS_TURN_CHARS);
  const turnLines = text.slice(previousLines);

  // Threads first, then what the turns touch, then whatever the words suggest, then the newest.
  const spoken = [...earlierLines, ...turnLines].join(" ");
  const ordered = new Map<string, GraphNode>();
  const add = (nodes: GraphNode[]) => {
    for (const node of nodes) if (node.type !== "topic") ordered.set(node.id, node);
  };
  const topics = topicsOf(graph);
  add(openThreads(graph));
  add(neighbourhood(graph, touches, 1).nodes);
  add(candidatesFor(graph, spoken));
  add(graph.nodes.slice(-RECENT_NODES));

  const topicLines = topics.map((node) => describeNode(node, aliases));
  const nodes = [...ordered.values()];
  const nodeLines = withinBudget(
    nodes.map((node) => describeNode(node, aliases)),
    CONTEXT_BUDGET_CHARS * 0.75,
  );
  const shown = new Set(nodes.slice(0, nodeLines.length).map((node) => node.id));
  const edgeLines = withinBudget(
    graph.edges
      .filter((edge) => shown.has(edge.srcId) && shown.has(edge.dstId))
      .map((edge) => describeEdge(edge, aliases)),
    CONTEXT_BUDGET_CHARS * 0.25,
  );

  const prompt = [
    "People:",
    ...people,
    "",
    ...(earlierLines.length > 0
      ? ["Earlier turns (context for replies; do not extract these again):", ...earlierLines, ""]
      : []),
    "New turns (extract these, using earlier turns to understand replies):",
    ...turnLines,
    "",
    "Topics already in the graph (reuse one whenever it fits):",
    ...orNone(topicLines),
    "",
    "Items already in the graph:",
    ...orNone(nodeLines),
    "",
    "Edges among them:",
    ...orNone(edgeLines),
    ...(removed.length > 0
      ? ["", "Removed by a person, never add again:", ...describeRemoved(removed)]
      : []),
  ].join("\n");

  return { prompt, labels };
}
