import type { Migration } from "@app/storage-sqlite/database";

/** Append a step to change the schema; never edit one that has shipped. */
const steps: string[] = [
  `
  CREATE TABLE meetings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    first_seen_at INTEGER NOT NULL,
    last_recorded_at INTEGER NOT NULL
  );

  CREATE TABLE sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    started_at INTEGER NOT NULL,
    ended_at INTEGER
  );
  CREATE INDEX sessions_by_meeting ON sessions(meeting_id, started_at);

  CREATE TABLE speakers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE captions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    source_id TEXT NOT NULL,
    speaker_id TEXT NOT NULL REFERENCES speakers(id),
    text TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (session_id, source_id)
  );
  CREATE INDEX captions_by_session ON captions(session_id, id);
  `,
  // Occurrences sit between a meeting and its recordings. Recordings already saved are grouped by the
  // rule new ones follow: within four hours of the one before is the same sitting.
  `
  CREATE TABLE occurrences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'meeting' CHECK (kind IN ('meeting', 'thought')),
    title TEXT,
    started_at INTEGER NOT NULL,
    confidential INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER
  );
  CREATE INDEX occurrences_by_meeting ON occurrences(meeting_id, started_at);

  ALTER TABLE sessions ADD COLUMN occurrence_id INTEGER REFERENCES occurrences(id) ON DELETE CASCADE;
  ALTER TABLE sessions ADD COLUMN end_reason TEXT
    CHECK (end_reason IN ('stopped', 'ended', 'lost', 'interrupted'));

  INSERT INTO occurrences (meeting_id, started_at)
  SELECT meeting_id, started_at FROM (
    SELECT meeting_id, started_at,
      LAG(COALESCE(ended_at, started_at)) OVER (PARTITION BY meeting_id ORDER BY started_at, id) AS previous_end
    FROM sessions)
  WHERE previous_end IS NULL OR started_at - previous_end > 14400000
  ORDER BY started_at;

  UPDATE sessions SET occurrence_id = (
    SELECT o.id FROM occurrences o
    WHERE o.meeting_id = sessions.meeting_id AND o.started_at <= sessions.started_at
    ORDER BY o.started_at DESC, o.id DESC LIMIT 1);
  CREATE INDEX sessions_by_occurrence ON sessions(occurrence_id, started_at);

  CREATE TABLE session_gaps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('paused', 'captions_off', 'lost', 'asleep')),
    started_at INTEGER NOT NULL,
    ended_at INTEGER
  );
  CREATE INDEX session_gaps_by_session ON session_gaps(session_id, started_at);
  `,
];

/** Databases made before shared storage tracked this module in PRAGMA user_version. */
export const transcriptsMigration: Migration = {
  module: "transcripts",
  steps,
  adoptUserVersion: true,
};
