import { expect, test } from "bun:test";
import type { GraphNode, GraphQuote } from "@app/contracts";
import { layoutFlow } from "@app/features/shared/flow/flow-layout";
import { OTHERS, UNSORTED, buildFlow } from "@app/features/shared/flow/flow-model";

const node = (id: string, changes: Partial<GraphNode> = {}): GraphNode =>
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

const quote = (nodeId: string, captionId: string, speaker = "Dana", saidAt = 1): GraphQuote => ({
  nodeId,
  sessionId: 1,
  captionId,
  quote: "words",
  speaker,
  speakerId: speaker.toLowerCase(),
  saidAt,
});

const speakers = [
  { key: "dana", name: "Dana" },
  { key: "raj", name: "Raj" },
];

test("a line behind two items is two strokes, a repeated one is a single stroke, and none are lost on the way", () => {
  const nodes = [
    node("launch", { type: "topic", status: "active" }),
    node("march", { topicId: "launch", status: "adopted" }),
    node("cost", { type: "risk", status: "raised" }),
    node("acme", { type: "entity", status: "mentioned" }),
  ];
  const quotes = [
    quote("march", "a"),
    quote("march", "a"),
    quote("cost", "a"),
    quote("cost", "b", "Raj"),
    quote("acme", "b", "Raj"),
  ];
  const flow = buildFlow({ nodes, quotes, speakers });
  expect(flow.strokes.map((stroke) => stroke.id)).toEqual(["march|1:a", "cost|1:a", "cost|1:b"]);
  expect(flow.topics.map((topic) => topic.id)).toEqual(["launch", UNSORTED]);

  const layout = layoutFlow(flow, { width: 1200, height: 700 });
  expect(layout.strokes).toHaveLength(3);
  for (const { stops } of layout.strokes) {
    expect(stops).toHaveLength(4);
    expect(stops.every(({ x, y }) => Number.isFinite(x) && y > 0 && y < layout.height)).toBe(true);
  }
  expect(new Set(layout.speakers.map((speaker) => speaker.height)).size).toBe(1);
});

test("a replay shows each item as it stood when the words were said", () => {
  const nodes = [node("ship", { type: "decision", status: "reversed" })];
  const quotes = [quote("ship", "a", "Dana", 10), quote("ship", "b", "Raj", 30)];
  const moments = [
    { nodeId: "ship", status: "tentative", at: 10 },
    { nodeId: "ship", status: "decided", at: 20 },
    { nodeId: "ship", status: "reversed", at: 30 },
  ];
  const at = (until: number) => buildFlow({ nodes, quotes, speakers, moments, until }).items[0];
  expect(at(5)).toBeUndefined();
  expect(at(12)).toMatchObject({ status: "tentative", outcome: "open" });
  expect(at(25)).toMatchObject({ status: "decided", outcome: "agreed" });
  expect(at(40)).toMatchObject({ outcome: "dropped", wasInk: true });
});

test("with many topics and voices, the largest topics and latest voices stay and the rest are grouped", () => {
  const nodes = Array.from({ length: 12 }, (_, index) => [
    node(`t${index}`, { type: "topic", status: "active" }),
    node(`i${index}`, { topicId: `t${index}` }),
  ]).flat();
  const quotes = Array.from({ length: 12 }, (_, index) => [
    quote(`i${index}`, `a${index}`, `P${index}`, index),
    ...(index < 3 ? [quote(`i${index}`, `b${index}`, `P${index}`, index)] : []),
  ]).flat();
  const flow = buildFlow({ nodes, quotes, speakers: [] });
  expect(flow.topics).toHaveLength(7);
  expect(flow.topics.slice(0, 3).map((topic) => topic.id)).toEqual(["t0", "t1", "t2"]);
  expect(flow.topics.at(-1)?.id).toBe(OTHERS);
  expect(flow.speakers).toHaveLength(8);
  expect(flow.speakers.some((speaker) => speaker.name === "P11")).toBe(true);
  expect(flow.strokes).toHaveLength(quotes.length);
});
