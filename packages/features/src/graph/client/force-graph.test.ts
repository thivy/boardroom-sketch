import { expect, test } from "bun:test";
import type { GraphEdge, GraphNode, MeetingGraph } from "@app/contracts";
import { createForceGraph } from "@app/features/graph/client/force-graph";

const node = (id: string, topicId: string | null = null): GraphNode => ({
  id,
  graphId: 1,
  rootId: id,
  type: "proposal",
  status: "proposed",
  title: id,
  topicId,
  origin: "stated",
  confidence: 1,
  attrs: {},
  people: [],
  createdAt: 0,
  updatedAt: 0,
});

const edge: GraphEdge = {
  id: "edge",
  graphId: 1,
  type: "supports",
  family: "build",
  srcId: "a",
  dstId: "b",
  origin: "stated",
  confidence: 1,
  rationale: "",
  createdAt: 0,
};

test("repels disconnected nodes and keeps valid relationships selectable", () => {
  const graph: MeetingGraph = {
    graphId: 1,
    occurrenceId: 1,
    nodes: [node("a"), node("b", "a"), node("c")],
    edges: [edge, { ...edge, id: "missing", dstId: "missing" }],
  };
  const model = createForceGraph(graph, 800, 600);
  expect(model.links.map((link) => link.edge?.id)).toEqual(["edge"]);
  expect(model.adjacency.get("a")?.has("b")).toBe(true);
  expect(model.adjacency.get("b")?.has("a")).toBe(true);
  expect(model.adjacency.get("c")?.size).toBe(0);
  for (const [index, a] of model.nodes.entries()) {
    expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
    for (const b of model.nodes.slice(index + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(100);
    }
  }
  model.pin("a", 100, 120);
  expect(model.nodes[0].fx).toBe(100);
  model.release("a");
  expect(model.nodes[0].fx).toBeNull();
  const unsubscribe = model.subscribe(() => {});
  unsubscribe();
});

test("initial transform fits a large disconnected graph", () => {
  const graph: MeetingGraph = {
    graphId: 1,
    occurrenceId: 1,
    nodes: Array.from({ length: 60 }, (_, i) => node(String(i))),
    edges: [],
  };
  const model = createForceGraph(graph, 800, 600);
  const { scaleX, scaleY, translateX, translateY } = model.initialTransform;
  for (const node of model.nodes) {
    expect(node.x * scaleX + translateX).toBeGreaterThanOrEqual(0);
    expect(node.x * scaleX + translateX).toBeLessThanOrEqual(800);
    expect(node.y * scaleY + translateY).toBeGreaterThanOrEqual(0);
    expect(node.y * scaleY + translateY).toBeLessThanOrEqual(600);
  }
});

test("shows topic membership without duplicating an existing edge", () => {
  const graph: MeetingGraph = {
    graphId: 1,
    occurrenceId: 1,
    nodes: [node("a"), node("b", "a"), node("c", "a")],
    edges: [edge],
  };
  const model = createForceGraph(graph, 800, 600);
  expect(model.links).toHaveLength(2);
  expect(model.links.filter((link) => !link.edge).map((link) => link.target.id)).toEqual(["c"]);
  expect([...model.adjacency.get("a")!].sort()).toEqual(["b", "c"]);
});
