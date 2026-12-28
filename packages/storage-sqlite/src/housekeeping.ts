import type { Housekeeping } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { chatsMigration } from "@app/storage-sqlite/chats";
import { migrate } from "@app/storage-sqlite/database";
import { graphMigration } from "@app/storage-sqlite/graph-schema";
import { inTransaction } from "@app/storage-sqlite/graph-statements";
import { pipelineLogMigration } from "@app/storage-sqlite/pipeline-log";
import { pocsMigration } from "@app/storage-sqlite/pocs";
import { seriesMigration } from "@app/storage-sqlite/series";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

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
