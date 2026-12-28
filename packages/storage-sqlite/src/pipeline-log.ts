import { PIPELINE_EVENT_KINDS } from "@app/contracts";
import type { PipelineEvent, PipelineEventKind, PipelineLog } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate, type Migration } from "@app/storage-sqlite/database";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

const KINDS: PipelineEventKind[] = ["triage", "extract", "rejection", "error"];

/** Append a step to change the schema; never edit one that has shipped. */
export const pipelineLogMigration: Migration = {
  module: "pipeline_log",
  steps: [
    `
    CREATE TABLE pipeline_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN (${KINDS.map((kind) => `'${kind}'`).join(", ")})),
      detail TEXT NOT NULL CHECK (json_valid(detail)),
      created_at INTEGER NOT NULL
    );
    CREATE INDEX pipeline_events_by_meeting ON pipeline_events(meeting_id, kind, id);
    `,
    // Events follow the graph to its occurrence. Turn ids start with the recording they came from.
    `
    ALTER TABLE pipeline_events RENAME TO old_pipeline_events;
    DROP INDEX pipeline_events_by_meeting;
    CREATE TABLE pipeline_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN (${PIPELINE_EVENT_KINDS.map((kind) => `'${kind}'`).join(", ")})),
      detail TEXT NOT NULL CHECK (json_valid(detail)),
      created_at INTEGER NOT NULL
    );
    CREATE INDEX pipeline_events_by_occurrence ON pipeline_events(occurrence_id, kind, id);
    INSERT INTO pipeline_events (id, occurrence_id, kind, detail, created_at)
    SELECT id, occurrence_id, kind, detail, created_at FROM (
      SELECT e.id, e.kind, e.detail, e.created_at, COALESCE(
        (SELECT s.occurrence_id FROM sessions s WHERE s.id = CAST(
          COALESCE(json_extract(e.detail, '$.turnId'), json_extract(e.detail, '$.turnIds[0]')) AS INTEGER)),
        (SELECT s.occurrence_id FROM sessions s
         WHERE s.meeting_id = e.meeting_id ORDER BY s.started_at DESC LIMIT 1)) AS occurrence_id
      FROM old_pipeline_events e)
    WHERE occurrence_id IS NOT NULL ORDER BY id;
    DROP TABLE old_pipeline_events;
    `,
  ],
};

/** Keeps the graph pipeline's decisions in the shared database, next to the transcripts they are about. */
export function pipelineLogSqlite(db: Database): PipelineLog {
  // Events point at meetings, so the transcripts tables come first.
  migrate(db, transcriptsMigration);
  migrate(db, pipelineLogMigration);

  const insert = db.prepare(
    "INSERT INTO pipeline_events (occurrence_id, kind, detail, created_at) VALUES (?, ?, ?, ?)",
  );
  const select = db.prepare(`
    SELECT id, occurrence_id, kind, detail, created_at FROM pipeline_events
    WHERE occurrence_id = ? AND (? IS NULL OR kind = ?)
    ORDER BY id DESC LIMIT ?`);

  return {
    async record(occurrenceId, kind, detail) {
      insert.run(occurrenceId, kind, JSON.stringify(detail), Date.now());
    },

    async list(occurrenceId, filter) {
      const kind = filter?.kind ?? null;
      const rows = select.all(occurrenceId, kind, kind, filter?.limit ?? 500) as {
        id: number;
        occurrence_id: number;
        kind: PipelineEventKind;
        detail: string;
        created_at: number;
      }[];
      return rows
        .map((row): PipelineEvent => ({
          id: row.id,
          occurrenceId: row.occurrence_id,
          kind: row.kind,
          detail: JSON.parse(row.detail),
          createdAt: row.created_at,
        }))
        .reverse();
    },
  };
}
