import type { Housekeeping, RemovalPreview } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { chatsMigration } from "./chats";
import { migrate } from "./database";
import { graphMigration } from "./graph-schema";
import { inTransaction } from "./graph-statements";
import { pipelineLogMigration } from "./pipeline-log";
import { pocsMigration } from "./pocs";
import { seriesMigration } from "./series";
import { transcriptsMigration } from "./transcripts-schema";
import { workspacesMigration } from "./workspaces";

type LineRow = { id: number; occurrence_id: number; text: string; speaker: string };

/**
 * An item is built from a line when the line made it or named it. One the line only added support to
 * stays, without that quote.
 */
const BUILT_FROM = `
  SELECT DISTINCT COALESCE(n.merged_into, n.id) AS id
  FROM graph_evidence v
  JOIN graph_ops o ON o.id = v.op_id
  JOIN graph_nodes n ON n.id = o.node_id
  WHERE v.caption_id = ?1 AND (
    o.kind = 'create_node'
    OR (o.kind = 'update_node' AND json_extract(o.detail, '$.changed.title') IS NOT NULL))`;

/**
 * Changes that touch every store at once. Moving, removing or deleting part of a meeting has to reach
 * its graph, log, chat and prototypes in the same transaction, or words would be left behind.
 */
export function housekeepingSqlite(db: Database): Housekeeping {
  migrate(db, transcriptsMigration);
  migrate(db, graphMigration);
  migrate(db, pipelineLogMigration);
  migrate(db, chatsMigration);
  migrate(db, pocsMigration);
  migrate(db, seriesMigration);
  migrate(db, workspacesMigration);

  const findLine = db.prepare(`
    SELECT c.id, s.occurrence_id, c.text, p.name AS speaker
    FROM captions c JOIN sessions s ON s.id = c.session_id JOIN speakers p ON p.id = c.speaker_id
    WHERE c.session_id = ? AND c.source_id = ?`);
  const builtItems = db.prepare(`
    SELECT DISTINCT n.title FROM graph_nodes n JOIN graphs g ON g.id = n.graph_id AND g.state = 'current'
    WHERE n.id IN (${BUILT_FROM}) AND n.deleted_at IS NULL ORDER BY n.title`);
  const affectedPocs = db.prepare(`
    SELECT DISTINCT p.id, p.title FROM pocs p
    LEFT JOIN poc_ideas i ON i.poc_id = p.id
    LEFT JOIN poc_versions pv ON pv.poc_id = p.id
    LEFT JOIN poc_references r ON r.version_id = pv.id
    LEFT JOIN captions c ON c.session_id = r.session_id AND c.source_id = r.source_id
    WHERE c.id = ?1 OR i.root_id IN (SELECT root_id FROM graph_nodes WHERE id IN (${BUILT_FROM}))
    ORDER BY p.id`);
  const hasChat = db.prepare("SELECT 1 FROM chat_messages WHERE occurrence_id = ? LIMIT 1");
  const deletePoc = db.prepare("DELETE FROM pocs WHERE id = ?");

  const removeWhatItBuilt = [
    `DELETE FROM theme_topics WHERE topic_root IN (
       SELECT root_id FROM graph_nodes WHERE type = 'topic' AND id IN (${BUILT_FROM}))`,
    `DELETE FROM graph_edges WHERE id IN (
       SELECT o.edge_id FROM graph_ops o JOIN graph_evidence v ON v.op_id = o.id
       WHERE v.caption_id = ?1 AND o.kind = 'add_edge')`,
    `DELETE FROM graph_nodes WHERE id IN (${BUILT_FROM})`,
    // A rationale can repeat the words even when the item it is about stays.
    `UPDATE graph_ops SET rationale = 'The line behind this was removed'
     WHERE rationale IS NOT NULL AND id IN (SELECT op_id FROM graph_evidence WHERE caption_id = ?1)`,
  ].map((sql) => db.prepare(sql));
  const forgetWhatWasWritten = [
    "DELETE FROM pipeline_events WHERE occurrence_id = ?",
    "DELETE FROM poc_suggestions WHERE occurrence_id = ?",
    "DELETE FROM chat_messages WHERE occurrence_id = ?",
    "UPDATE graphs SET summary = NULL WHERE occurrence_id = ?",
  ].map((sql) => db.prepare(sql));
  const deleteCaption = db.prepare("DELETE FROM captions WHERE id = ?");
  const deleteUnusedSpeakers = db.prepare(`
    DELETE FROM speakers WHERE id NOT IN (SELECT speaker_id FROM captions)
      AND id NOT IN (SELECT speaker_id FROM graph_node_person)`);

  const sessionAt = db.prepare("SELECT occurrence_id, started_at FROM sessions WHERE id = ?");
  const insertOccurrence = db.prepare(`
    INSERT INTO occurrences (meeting_id, kind, title, started_at, confidential)
    SELECT meeting_id, kind, title, ?, confidential FROM occurrences WHERE id = ? RETURNING id`);
  const moveLater = db.prepare(
    "UPDATE sessions SET occurrence_id = ? WHERE occurrence_id = ? AND started_at >= ?",
  );
  const moveAll = db.prepare("UPDATE sessions SET occurrence_id = ? WHERE occurrence_id = ?");
  const hasEarlier = db.prepare(
    "SELECT 1 FROM sessions WHERE occurrence_id = ? AND started_at < ? LIMIT 1",
  );
  const previous = db.prepare(`
    SELECT p.id FROM occurrences o
    JOIN occurrences p ON p.meeting_id = o.meeting_id AND p.started_at < o.started_at AND p.deleted_at IS NULL
    WHERE o.id = ? ORDER BY p.started_at DESC LIMIT 1`);
  const hasCurrent = db.prepare(
    "SELECT 1 FROM graphs WHERE occurrence_id = ? AND state = 'current'",
  );
  const archiveGraphs = db.prepare(
    "UPDATE graphs SET state = 'archived' WHERE occurrence_id = ? AND state = 'current'",
  );
  const highestVersion = db.prepare(
    "SELECT COALESCE(MAX(version), 0) AS n FROM graphs WHERE occurrence_id = ?",
  );
  const moveGraphs = db.prepare(
    "UPDATE graphs SET occurrence_id = ?, version = version + ? WHERE occurrence_id = ?",
  );
  const moveRest = [
    "UPDATE pipeline_events SET occurrence_id = ? WHERE occurrence_id = ?",
    "UPDATE chat_messages SET occurrence_id = ? WHERE occurrence_id = ?",
    "UPDATE pocs SET occurrence_id = ? WHERE occurrence_id = ?",
    "UPDATE OR IGNORE poc_suggestions SET occurrence_id = ? WHERE occurrence_id = ?",
    "UPDATE OR IGNORE workspace_meetings SET occurrence_id = ? WHERE occurrence_id = ?",
  ].map((sql) => db.prepare(sql));
  const deleteRow = db.prepare("DELETE FROM occurrences WHERE id = ?");
  const hide = db.prepare(
    "UPDATE occurrences SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL",
  );
  const show = db.prepare("UPDATE occurrences SET deleted_at = NULL WHERE id = ?");
  const purge = db.prepare(
    "DELETE FROM occurrences WHERE deleted_at IS NOT NULL AND deleted_at < ?",
  );
  const deleteEmptyMeetings = db.prepare(
    "DELETE FROM meetings WHERE id NOT IN (SELECT meeting_id FROM occurrences)",
  );

  /** Words that were deleted can still sit in the write-ahead log; empty it. */
  const emptyLog = () => db.exec("PRAGMA wal_checkpoint(TRUNCATE)");

  return {
    async split(sessionId) {
      const session = sessionAt.get(sessionId) as {
        occurrence_id: number;
        started_at: number;
      } | null;
      if (!session) throw new Error("No such recording");
      if (!hasEarlier.get(session.occurrence_id, session.started_at)) return session.occurrence_id;
      return inTransaction(db, () => {
        const { id } = insertOccurrence.get(session.started_at, session.occurrence_id) as {
          id: number;
        };
        moveLater.run(id, session.occurrence_id, session.started_at);
        return id;
      });
    },

    async join(occurrenceId) {
      const before = previous.get(occurrenceId) as { id: number } | null;
      if (!before) throw new Error("There is no earlier meeting in this series to join it to");
      return inTransaction(db, () => {
        moveAll.run(before.id, occurrenceId);
        if (hasCurrent.get(before.id)) archiveGraphs.run(occurrenceId);
        const { n } = highestVersion.get(before.id) as { n: number };
        moveGraphs.run(before.id, n, occurrenceId);
        for (const move of moveRest) move.run(before.id, occurrenceId);
        deleteRow.run(occurrenceId);
        return before.id;
      });
    },

    async occurrenceOf(sessionId) {
      return (sessionAt.get(sessionId) as { occurrence_id: number } | null)?.occurrence_id;
    },

    async previewRemoval(sessionId, captionId): Promise<RemovalPreview | undefined> {
      const line = findLine.get(sessionId, captionId) as LineRow | null;
      if (!line) return undefined;
      return {
        text: line.text,
        speaker: line.speaker,
        items: (builtItems.all(line.id) as { title: string }[]).map((row) => row.title),
        pocs: affectedPocs.all(line.id) as { id: number; title: string }[],
        chat: hasChat.get(line.occurrence_id) !== null,
      };
    },

    async removeLine(sessionId, captionId, { pocs }) {
      const line = findLine.get(sessionId, captionId) as LineRow | null;
      if (!line) return undefined;
      inTransaction(db, () => {
        if (pocs) {
          for (const poc of affectedPocs.all(line.id) as { id: number }[]) deletePoc.run(poc.id);
        }
        for (const step of removeWhatItBuilt) step.run(line.id);
        for (const step of forgetWhatWasWritten) step.run(line.occurrence_id);
        deleteCaption.run(line.id);
        deleteUnusedSpeakers.run();
      });
      emptyLog();
      return line.occurrence_id;
    },

    async deleteOccurrence(id) {
      hide.run(Date.now(), id);
    },

    async restoreOccurrence(id) {
      show.run(id);
    },

    async purgeDeleted(before) {
      const removed = inTransaction(db, () => {
        const { changes } = purge.run(before);
        if (changes > 0) {
          deleteEmptyMeetings.run();
          deleteUnusedSpeakers.run();
        }
        return Number(changes);
      });
      if (removed > 0) emptyLog();
      return removed;
    },
  };
}
