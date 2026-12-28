import {
  GraphRuleError,
  type CommandResult,
  type CreateNodeInput,
  type GraphCommand,
  type GraphStore,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate } from "@app/storage-sqlite/database";
import { createGraphCommands } from "@app/storage-sqlite/graph-commands";
import { createGraphQueries } from "@app/storage-sqlite/graph-queries";
import { graphMigration } from "@app/storage-sqlite/graph-schema";
import type { Run } from "@app/storage-sqlite/graph-rules";
import { inTransaction, prepareGraphStatements } from "@app/storage-sqlite/graph-statements";
import { createGraphVersions } from "@app/storage-sqlite/graph-versions";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

export function prepareGraph(db: Database) {
  // The graph points at meetings, speakers and captions, so their tables come first.
  migrate(db, transcriptsMigration);
  migrate(db, graphMigration);

  const statements = prepareGraphStatements(db);
  const queries = createGraphQueries(statements);
  const commands = createGraphCommands(db, statements, queries);

  // The caller owns the transaction so a board completion can commit with the graph.
  function apply(batch: GraphCommand[], source: Run["source"] = "stated") {
    const run: Run = { source, refs: new Map() };
    const results: CommandResult[] = [];
    for (const command of batch) {
      db.exec("SAVEPOINT command");
      try {
        const outcome = commands.execute(command, run);
        db.exec("RELEASE command");
        results.push({ ok: true, ...outcome, opId: commands.lastOpId() });
      } catch (error) {
        db.exec("ROLLBACK TO command");
        db.exec("RELEASE command");
        if (!(error instanceof GraphRuleError)) throw error;
        results.push({ ok: false, code: error.code, message: error.message });
      }
    }
    return results;
  }

  return { statements, queries, commands, apply };
}

export function graphSqlite(db: Database): GraphStore {
  const { statements, queries, commands, apply } = prepareGraph(db);
  const { nodeById, edgeById } = queries;
  const { single } = commands;
  const versions = createGraphVersions(statements, commands);

  // A build that was going when the server stopped can never finish, and nothing points at it.
  db.exec("DELETE FROM graphs WHERE state = 'building'");

  const transaction = <T>(work: () => T): T => inTransaction(db, work);

  return {
    async ensureGraph(occurrenceId) {
      return transaction(() => versions.ensure(occurrenceId));
    },
    async listGraphs(occurrenceId) {
      return versions.list(occurrenceId);
    },
    async startVersion(occurrenceId, { keepRoots = [] } = {}) {
      return transaction(() => versions.start(occurrenceId, keepRoots));
    },
    async makeCurrent(graphId) {
      return transaction(() => versions.makeCurrent(graphId));
    },
    async discardVersion(graphId) {
      versions.discard(graphId);
    },
    async setSummary(graphId, summary) {
      versions.setSummary(graphId, summary);
    },

    async createNode(input) {
      return single({ kind: "create_node", input: input as CreateNodeInput }, (o) =>
        nodeById(o.nodeId!),
      );
    },
    async updateNode(input) {
      return single({ kind: "update_node", input }, (o) => nodeById(o.nodeId!));
    },
    async setStatus(input) {
      return single({ kind: "set_status", input }, (o) => nodeById(o.nodeId!));
    },
    async mergeNodes(input) {
      return single({ kind: "merge_nodes", input }, (o) => nodeById(o.nodeId!));
    },
    async deleteNode(input) {
      single({ kind: "delete_node", input }, () => undefined);
    },
    async addEdge(input) {
      return single({ kind: "add_edge", input }, (o) => edgeById(o.edgeId!));
    },
    async deleteEdge(input) {
      single({ kind: "delete_edge", input }, () => undefined);
    },
    async linkPerson(input) {
      return single({ kind: "link_person", input }, (o) => nodeById(o.nodeId!));
    },
    async unlinkPerson(input) {
      return single({ kind: "unlink_person", input }, (o) => nodeById(o.nodeId!));
    },
    async addEvidence(input) {
      single({ kind: "add_evidence", input }, () => undefined);
    },

    async apply(commands, defaults) {
      return transaction(() => apply(commands, defaults?.source));
    },

    ...queries.reads,
  };
}
