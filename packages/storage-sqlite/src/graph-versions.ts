import type {
  GraphVersion,
  MeetingSummary,
  NodePerson,
  NodeType,
  Origin,
  PersonRole,
} from "@app/contracts";
import { orientEdge, speakerKey } from "@app/contracts";
import { randomUUID } from "node:crypto";
import type { GraphCommands } from "@app/storage-sqlite/graph-commands";
import {
  fail,
  toPerson,
  type EdgeRow,
  type NodeRow,
  type PersonRow,
} from "@app/storage-sqlite/graph-rules";
import type { GraphStatements } from "@app/storage-sqlite/graph-statements";

type VersionRow = {
  id: number;
  occurrence_id: number;
  version: number;
  state: GraphVersion["state"];
  summary: string | null;
  created_at: number;
  nodes: number;
};

type Quoted = { caption_id: number; quote: string };

const toVersion = (row: VersionRow): GraphVersion => ({
  id: row.id,
  occurrenceId: row.occurrence_id,
  version: row.version,
  state: row.state,
  createdAt: row.created_at,
  nodes: row.nodes,
  summary: row.summary ? (JSON.parse(row.summary) as MeetingSummary) : null,
});

/**
 * An occurrence's graphs over time. A rebuild starts beside the current graph and replaces it only
 * once it is complete, and starts from what people changed, confirmed or removed.
 */
export function createGraphVersions(statements: GraphStatements, commands: GraphCommands) {
  const {
    versionById,
    versionsOf,
    currentVersion,
    insertVersion,
    setVersionState,
    deleteVersion,
    setVersionSummary,
    nodesToCarry,
    nodesRemovedByPeople,
    selectNode,
    insertNode,
    insertPerson,
    insertEdge,
    softDeleteNode,
    peopleOf,
    evidenceOfNode,
    evidenceOfEdge,
    graphEdges,
  } = statements;

  const find = (id: number) => {
    const row = versionById.get(id) as VersionRow | null;
    return row ? toVersion(row) : fail("not_found", `No such graph: ${id}`);
  };

  const evidenceFrom = (rows: Quoted[]) =>
    rows.map(({ caption_id, quote }) => ({ captionId: caption_id, quote }));

  /** Copies a node, with its people and every quote behind it, and logs it as the new graph's first op for it. */
  function carry(graphId: number, row: NodeRow, topicId: string | null, at: number): string {
    const id = randomUUID();
    const people = (peopleOf.all(row.id) as PersonRow[]).map(toPerson);
    insertNode.run(
      id,
      graphId,
      row.root_id,
      row.type,
      row.status,
      row.title,
      topicId,
      row.origin,
      row.confidence,
      row.attrs,
      at,
      at,
    );
    for (const person of people) insertPerson.run(id, speakerKey(person), person.role, at);
    commands.record(
      graphId,
      "create_node",
      row.origin,
      { nodeId: id },
      {
        type: row.type as NodeType,
        status: row.status,
        title: row.title,
        topicId,
        origin: row.origin as Origin,
        confidence: row.confidence,
        attrs: JSON.parse(row.attrs),
        people: people.map(({ role, ...person }): NodePerson => ({
          ...person,
          role: role as PersonRole,
        })),
        carried: true,
        rootId: row.root_id,
      },
      { evidence: evidenceFrom(evidenceOfNode.all(row.id, row.id) as Quoted[]), rationale: null },
    );
    return id;
  }

  return {
    ensure(occurrenceId: number): GraphVersion {
      const current = currentVersion.get(occurrenceId) as VersionRow | null;
      if (current) return toVersion(current);
      const { id } = insertVersion.get(occurrenceId, "current", Date.now()) as { id: number };
      return find(id);
    },

    list: (occurrenceId: number): GraphVersion[] =>
      (versionsOf.all(occurrenceId) as VersionRow[]).map(toVersion),

    start(occurrenceId: number, keepRoots: string[]): GraphVersion {
      const at = Date.now();
      const before = currentVersion.get(occurrenceId) as VersionRow | null;
      const { id: graphId } = insertVersion.get(occurrenceId, "building", at) as { id: number };
      if (!before) return find(graphId);

      commands.at(at);
      const kept = nodesToCarry.all(before.id, JSON.stringify(keepRoots)) as NodeRow[];
      const known = new Set(kept.map((row) => row.id));
      for (const row of kept) {
        if (!row.topic_id || known.has(row.topic_id)) continue;
        known.add(row.topic_id);
        kept.push(selectNode.get(row.topic_id) as NodeRow);
      }

      const copies = new Map<string, string>();
      const topics = kept.filter((row) => row.type === "topic");
      const rest = kept.filter((row) => row.type !== "topic");
      for (const row of topics) copies.set(row.id, carry(graphId, row, null, at));
      for (const row of rest) {
        copies.set(row.id, carry(graphId, row, copies.get(row.topic_id ?? "") ?? null, at));
      }

      for (const edge of graphEdges.all(before.id) as EdgeRow[]) {
        const src = copies.get(edge.src_id);
        const dst = copies.get(edge.dst_id);
        if (!src || !dst) continue;
        const id = randomUUID();
        const ends = orientEdge(edge.type, src, dst);
        const { type, family, origin, confidence, rationale } = edge;
        insertEdge.run(
          id,
          graphId,
          ends.srcId,
          ends.dstId,
          type,
          family,
          origin,
          confidence,
          rationale,
          at,
        );
        commands.record(
          graphId,
          "add_edge",
          origin,
          { edgeId: id },
          { type, ...ends, origin, confidence, rationale },
          { evidence: evidenceFrom(evidenceOfEdge.all(edge.id) as Quoted[]), rationale },
        );
      }

      for (const row of nodesRemovedByPeople.all(before.id) as NodeRow[]) {
        const id = carry(graphId, row, null, at);
        softDeleteNode.run(at, at, id);
        commands.record(
          graphId,
          "delete_node",
          "human",
          { nodeId: id },
          { title: row.title, edges: [], ungrouped: [] },
          { evidence: [], rationale: "Removed by a person in an earlier version" },
        );
      }
      return find(graphId);
    },

    makeCurrent(graphId: number): GraphVersion {
      const next = find(graphId);
      const before = currentVersion.get(next.occurrenceId) as VersionRow | null;
      if (before && before.id !== graphId) setVersionState.run("archived", before.id);
      setVersionState.run("current", graphId);
      return find(graphId);
    },

    discard: (graphId: number) => void deleteVersion.run(graphId),

    setSummary: (graphId: number, summary: MeetingSummary) =>
      void setVersionSummary.run(JSON.stringify(summary), graphId),
  };
}
