import { afterEach, expect, test } from "bun:test";
import type {
  AppSettings,
  GraphNode,
  MeetingGraph,
  OccurrenceCaption,
  SettingsStore,
} from "@app/contracts";
import { DEFAULT_SETTINGS } from "@app/contracts";
import { withoutRepeats } from "@app/features/graph/server/build";
import { extractPrompt, triagePrompt, reviewContext, extractSchema } from "@app/agents/testing";
import { createLiveGraphSwitch } from "@app/features/graph/server/live-graph-switch";
import { planChanges } from "@app/features/graph/server/plan";
import { parseVerdict } from "@app/features/graph/server/triage";
import { createTurnBuilder, type Turn } from "@app/features/graph/server/turns";

const turn = (speaker: string, text: string, id = text): Turn => ({
  id: `1:${id}`,
  sessionId: 1,
  speakerId: speaker.toLowerCase(),
  speaker,
  lines: [{ id, text }],
  startedAt: 0,
  endedAt: 0,
});

const node = (id: string, changes: Partial<GraphNode>): GraphNode =>
  ({
    id,
    graphId: 1,
    rootId: id,
    type: "proposal",
    status: "proposed",
    title: id,
    topicId: null,
    origin: "stated",
    confidence: 1,
    attrs: {},
    people: [],
    createdAt: 0,
    updatedAt: 0,
    ...changes,
  }) as GraphNode;

function plan(
  turns: Turn[],
  changes: object[],
  nodes: GraphNode[] = [],
  removed: Parameters<typeof planChanges>[1]["removed"] = [],
) {
  const graph: MeetingGraph = { graphId: 1, occurrenceId: 1, nodes, edges: [] };
  const { labels } = extractPrompt({ turns, graph, touches: [] });
  return planChanges(extractSchema.parse({ changes }).changes, { graph, labels, removed });
}
const quote = (line: string, words: string) => [{ line, quote: words }];

test("a later shorthand picks up the corrected item, not stale wording or new evidence", () => {
  const decision = node("d", {
    type: "decision",
    status: "confirmed",
    title: "Mobile guest checkout",
    origin: "human",
  });
  const graph: MeetingGraph = {
    graphId: 1,
    occurrenceId: 1,
    edges: [],
    nodes: [
      ...Array.from({ length: 180 }, (_, i) =>
        node(`question-${i}`, {
          type: "question",
          status: "open",
          title: `Unrelated scheduling question number ${i}`,
          updatedAt: 1,
        }),
      ),
      decision,
    ],
  };
  const quotes = [
    {
      nodeId: "d",
      sessionId: 1,
      captionId: "early",
      speaker: "Lee",
      speakerId: "lee",
      quote: "The pilot is desktop only",
      saidAt: 1,
    },
  ];
  const reply = turn("Kim", "Delay the pilot by one week.");
  const triageInput = { turn: reply, earlier: [], graph, quotes };
  const extractInput = { turns: [reply], graph, touches: [], quotes };
  const { aliases, prompt: triage } = triagePrompt(triageInput);
  const { prompt, labels } = extractPrompt(extractInput);
  for (const text of [triage, prompt]) {
    expect(text).toContain(
      'decision/confirmed "Mobile guest checkout" (set by a person) (related words: pilot)',
    );
    expect(text).not.toContain("desktop only");
  }
  expect(
    parseVerdict({ route: "batch", expects: [], touches: ["n1"], wakeConnect: false }, aliases)
      .touches,
  ).toEqual(["question-0"]);
  expect(labels.aliases.resolve("n1")).toBe("d");
  expect(labels.aliases.resolve("n181")).toBeUndefined();
  expect(labels.lines.size).toBe(1);
  graph.nodes.pop();
  expect(triagePrompt(triageInput).prompt).not.toContain("Mobile guest checkout");
  expect(extractPrompt(extractInput).prompt).not.toContain("related words: pilot");
});

test("a topic can be named in words, and is made once from the item's own quote", () => {
  const { commands } = plan(
    [turn("Dana", "we ship the beta on the ninth"), turn("Raj", "the ninth is too early for me")],
    [
      {
        op: "add_node",
        ref: "$a",
        nodeType: "proposal",
        title: "Ship on the ninth",
        topic: "Launch date",
        evidence: quote("c1", "we ship the beta"),
      },
      {
        op: "add_node",
        ref: "$b",
        nodeType: "risk",
        title: "The ninth is too early",
        topic: "launch date",
        evidence: quote("c2", "the ninth is too early"),
      },
    ],
  );
  const created = commands.flatMap((item) => (item.kind === "create_node" ? [item] : []));
  expect(created.map((item) => item.input.title)).toEqual([
    "Launch date",
    "Ship on the ninth",
    "The ninth is too early",
  ]);
  expect(new Set(created.slice(1).map((item) => item.input.topicId))).toEqual(
    new Set([created[0].ref]),
  );
});

test("an objection challenges the item that was there, on behalf of whoever said it", () => {
  const idea = node("idea", { title: "Launch in March" });
  const { commands } = plan(
    [turn("Priya", "I really don't think March will work")],
    [
      {
        op: "set_status",
        target: "n1",
        status: "challenged",
        evidence: quote("c1", "don't think March will work"),
      },
    ],
    [idea],
  );
  expect(commands).toMatchObject([
    {
      kind: "link_person",
      input: { nodeId: "idea", role: "challenged_by", person: { speaker: "Priya" } },
    },
    { kind: "set_status", input: { nodeId: "idea", status: "challenged" } },
  ]);
});

test("a decision is made by saying so or by agreeing, never by one hopeful voice", () => {
  const decide = (turns: Turn[], evidence: object[]) =>
    plan(turns, [
      {
        op: "add_node",
        ref: "$a",
        nodeType: "decision",
        title: "Launch in March",
        status: "decided",
        evidence,
      },
    ]).commands.find((item) => item.kind === "create_node")!.input.status;
  const hopeful = turn("Raj", "we should launch in March");
  const agreeing = turn("Dana", "yes launch in March");
  expect(decide([hopeful], quote("c1", "launch in March"))).toBe("tentative");
  expect(
    decide(
      [hopeful, agreeing],
      [...quote("c1", "launch in March"), ...quote("c2", "yes launch in March")],
    ),
  ).toBe("decided");
  expect(
    decide([turn("Dana", "so decision we launch in March")], quote("c1", "we launch in March")),
  ).toBe("decided");
});

test("words nobody said, and items a person removed, never reach the graph", () => {
  const { commands, rejections } = plan(
    [turn("Raj", "maybe we add a dark theme one day", "x")],
    [
      {
        op: "add_node",
        ref: "$a",
        nodeType: "proposal",
        title: "Hire a designer",
        evidence: quote("c1", "we should hire a designer"),
      },
      {
        op: "add_node",
        ref: "$b",
        nodeType: "proposal",
        title: "Add a dark theme",
        evidence: quote("c1", "add a dark theme"),
      },
    ],
    [],
    [{ type: "proposal", title: "Dark theme", lines: ["1:x"] }],
  );
  expect(commands).toEqual([]);
  expect(rejections.map((item) => item.reason)).toEqual([
    "No quote was found on the line it names",
    "A person removed this",
  ]);
});

test("lines Teams showed again after a restart are read once", () => {
  const line = (sessionId: number, id: string, text: string): OccurrenceCaption => ({
    id,
    sessionId,
    text,
    speaker: "Dana",
    speakerId: "dana",
    at: 0,
    startedAt: 0,
  });
  const read = withoutRepeats([
    line(1, "a", "hello everyone"),
    line(1, "b", "we ship on the ninth"),
    line(2, "c", "We ship on the ninth."),
    line(2, "d", "and then we celebrate"),
  ]);
  expect(read.map((item) => item.id)).toEqual(["a", "b", "d"]);
});

test("a meeting too long to read whole keeps the lines its items came from", () => {
  const turns = Array.from({ length: 50 }, (_, index) =>
    turn("Dana", "x".repeat(11_980), `l${index}`),
  );
  const quotes = [
    {
      nodeId: "n",
      sessionId: 1,
      captionId: "l3",
      quote: "x",
      speaker: "Dana",
      speakerId: "dana",
      saidAt: 0,
    },
  ];
  const { labels } = reviewContext({
    turns,
    quotes,
    removed: [],
    graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
  });
  const kept = [...labels.lines.values()].map((item) => item.captionId);
  expect(kept).toHaveLength(10);
  expect(kept[0]).toBe("l3");
  expect(kept.at(-1)).toBe("l49");
});

test("continuous speech produces finished turns at the character limit without a pause", () => {
  const finished: Turn[] = [];
  const builder = createTurnBuilder(1, (turn) => finished.push(turn));
  const caption = (id: string, text: string) => ({
    id,
    text,
    speaker: "You",
    speakerId: "you",
    at: Date.now(),
  });
  builder.add(caption("first", "a".repeat(700)));
  builder.add(caption("first", "b".repeat(800)));
  expect(finished).toEqual([]);
  builder.add(caption("second", "c".repeat(700)));
  expect(finished.map((turn) => turn.lines)).toEqual([[{ id: "first", text: "b".repeat(800) }]]);
  builder.add(caption("first", "This line was already handed on"));
  builder.flush();
  expect(finished.map((turn) => turn.lines.map((line) => line.id))).toEqual([
    ["first"],
    ["second"],
  ]);
});

test("a short reply carries earlier words and retrieves their existing item", () => {
  const question = node("earlier", {
    type: "question",
    status: "answered",
    title: "Who will own the astronaut launch?",
  });
  const graph: MeetingGraph = {
    graphId: 1,
    occurrenceId: 1,
    nodes: [
      question,
      ...Array.from({ length: 12 }, (_, index) => node(`other-${index}`, { status: "adopted" })),
    ],
    edges: [],
  };
  const earlier = turn("Dana", "Who will own the astronaut launch?", "before");
  const reply = turn("Raj", "Actually I will take that on", "reply");
  const { prompt, labels } = extractPrompt({
    turns: [reply],
    graph,
    touches: [],
    before: [earlier],
  });
  expect(prompt).toContain("Earlier turns (context for replies; do not extract these again)");
  expect(prompt).toContain("[c1] Dana: Who will own the astronaut launch?");
  expect(prompt).toContain("[c2] Raj: Actually I will take that on");
  expect(prompt).toContain('question/answered "Who will own the astronaut launch?"');
  expect(labels.lines.get("c1")?.captionId).toBe("before");
  expect(labels.lines.get("c2")?.captionId).toBe("reply");
});

const saved: Partial<AppSettings> = {};
afterEach(() => {
  for (const key of Object.keys(saved)) delete saved[key as keyof AppSettings];
});

test("the live graph stays off until a person agrees, even if it was on before consent existed", async () => {
  saved.liveGraph = true;
  const store: SettingsStore = {
    get: async () => ({ ...DEFAULT_SETTINGS, ...saved }),
    update: async (changes) => ({ ...DEFAULT_SETTINGS, ...Object.assign(saved, changes) }),
  };
  const live = createLiveGraphSwitch(store);
  expect(await live.get()).toEqual({ enabled: false, consented: false });
  expect(await live.set(true, false)).toMatchObject({ enabled: false });
  expect(await live.set(true, true)).toEqual({ enabled: true, consented: true });
  expect(live.enabled()).toBe(true);
  await live.set(false, false);
  expect(await live.set(true, false)).toMatchObject({ enabled: true });
});
