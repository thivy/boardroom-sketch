import type { GraphEdge, GraphNode, MeetingGraph } from "@app/contracts";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";

export type ForceNode = SimulationNodeDatum & {
  id: string;
  node: GraphNode;
  x: number;
  y: number;
};

type ForceLink = SimulationLinkDatum<ForceNode> & {
  source: ForceNode;
  target: ForceNode;
  edge?: GraphEdge;
};

export function createForceGraph(graph: MeetingGraph, width: number, height: number) {
  const nodes: ForceNode[] = graph.nodes.map((node, index) => ({
    id: node.id,
    node,
    x: width / 2 + Math.cos(index * 2.4) * (30 + index * 6),
    y: height / 2 + Math.sin(index * 2.4) * (30 + index * 6),
  }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const adjacency = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  const links: ForceLink[] = graph.edges.flatMap((edge) => {
    const source = byId.get(edge.srcId);
    const target = byId.get(edge.dstId);
    if (!source || !target) return [];
    adjacency.get(source.id)?.add(target.id);
    adjacency.get(target.id)?.add(source.id);
    return [{ source, target, edge }];
  });
  const topicLinks: ForceLink[] = nodes.flatMap((node) => {
    const topic = node.node.topicId && byId.get(node.node.topicId);
    if (!topic || adjacency.get(node.id)?.has(topic.id)) return [];
    adjacency.get(node.id)?.add(topic.id);
    adjacency.get(topic.id)?.add(node.id);
    return [{ source: topic, target: node }];
  });
  const simulation = forceSimulation(nodes)
    .force("charge", forceManyBody<ForceNode>().strength(-1800))
    .force("collision", forceCollide<ForceNode>().radius(65))
    .force(
      "links",
      forceLink<ForceNode, ForceLink>([...links, ...topicLinks])
        .distance(165)
        .strength(0.35),
    )
    .force("center", forceCenter(width / 2, height / 2))
    .force("x", forceX(width / 2).strength(0.06))
    .force("y", forceY(height / 2).strength(0.06))
    .stop();
  simulation.tick(180);
  const fit = () => {
    const xs = nodes.map((node) => node.x);
    const ys = nodes.map((node) => node.y);
    const left = Math.min(...xs, width / 2) - 100;
    const right = Math.max(...xs, width / 2) + 100;
    const top = Math.min(...ys, height / 2) - 80;
    const bottom = Math.max(...ys, height / 2) + 100;
    const scale = Math.min(1, width / (right - left), height / (bottom - top));
    return {
      scaleX: scale,
      scaleY: scale,
      translateX: width / 2 - ((left + right) / 2) * scale,
      translateY: height / 2 - ((top + bottom) / 2) * scale,
      skewX: 0,
      skewY: 0,
    };
  };

  let version = 0;
  let hovered: string | undefined;
  const listeners = new Set<() => void>();
  const notify = () => {
    version++;
    listeners.forEach((listener) => listener());
  };
  simulation.on("tick", notify);
  return {
    nodes,
    links: [...links, ...topicLinks],
    adjacency,
    initialTransform: fit(),
    fit,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) simulation.stop();
      };
    },
    getSnapshot: () => version,
    getHovered: () => hovered,
    hover(id: string | undefined) {
      if (hovered === id) return;
      hovered = id;
      notify();
    },
    pin(id: string, x: number, y: number) {
      const node = byId.get(id);
      if (!node) return;
      node.fx = x;
      node.fy = y;
      simulation.alpha(0.3).restart();
    },
    release(id: string) {
      const node = byId.get(id);
      if (!node) return;
      node.fx = null;
      node.fy = null;
      simulation.alphaTarget(0);
    },
  };
}
