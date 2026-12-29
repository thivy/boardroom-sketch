import {
  SAME_SITTING_MS,
  speakerKey,
  type Caption,
  type Gap,
  type GapKind,
  type Meeting,
  type Occurrence,
  type OccurrenceCaption,
  type OccurrenceKind,
  type OccurrenceSpeaker,
  type OccurrenceTranscript,
  type SessionEnd,
  type SessionTranscript,
  type StoredSession,
  type TranscriptStore,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate } from "@app/storage-sqlite/database";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

type SessionRow = {
  id: number;
  meeting_id: string;
  occurrence_id: number;
  started_at: number;
  ended_at: number | null;
  end_reason: SessionEnd | null;
  caption_count: number;
};

type OccurrenceRow = {
  id: number;
  meeting_id: string;
  kind: OccurrenceKind;
  title: string;
  started_at: number;
};

type CaptionRow = {
  session_id: number;
  source_id: string;
  text: string;
  started_at: number;
  updated_at: number;
  speaker_id: string;
  speaker: string;
};

type GapRow = {
  id: number;
  session_id: number;
  kind: GapKind;
  started_at: number;
  ended_at: number | null;
};

const SESSION_COLUMNS = `
  s.id, s.meeting_id, s.occurrence_id, s.started_at, s.ended_at, s.end_reason,
  (SELECT COUNT(*) FROM captions c WHERE c.session_id = s.id) AS caption_count`;

const OCCURRENCE_COLUMNS = `
  o.id, o.meeting_id, o.kind, COALESCE(o.title, m.title) AS title, o.started_at`;

const toSession = (row: SessionRow): StoredSession => ({
  id: row.id,
  meetingId: row.meeting_id,
  occurrenceId: row.occurrence_id,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  endReason: row.end_reason,
  captionCount: row.caption_count,
});

const toCaption = (row: CaptionRow): Caption & { startedAt: number } => ({
  id: row.source_id,
  speaker: row.speaker,
  speakerId: row.speaker_id.startsWith("name:") ? "" : row.speaker_id,
  text: row.text,
  at: row.updated_at,
  startedAt: row.started_at,
});

const toGap = (row: GapRow): Gap => ({
  id: row.id,
  sessionId: row.session_id,
  kind: row.kind,
  startedAt: row.started_at,
  endedAt: row.ended_at,
});

/** Keeps transcripts in the shared database (see `openDatabase`). */
export function transcriptsSqlite(db: Database): TranscriptStore {
  migrate(db, transcriptsMigration);

  // A crash or a killed server leaves sessions open; end them at their last caption.
  db.exec(`
    UPDATE sessions
    SET end_reason = 'interrupted',
        ended_at = COALESCE((SELECT MAX(updated_at) FROM captions WHERE session_id = sessions.id), started_at)
    WHERE ended_at IS NULL;
    UPDATE session_gaps
    SET ended_at = MAX(started_at, (SELECT ended_at FROM sessions WHERE id = session_gaps.session_id))
    WHERE ended_at IS NULL;`);

  const upsertMeeting = db.prepare(`
    INSERT INTO meetings (id, title, first_seen_at, last_recorded_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, last_recorded_at = excluded.last_recorded_at`);
  const lastOccurrence = db.prepare(`
    SELECT o.id, MAX(COALESCE(s.ended_at, ?)) AS ended_at
    FROM occurrences o JOIN sessions s ON s.occurrence_id = o.id
    WHERE o.meeting_id = ? AND o.deleted_at IS NULL
    GROUP BY o.id ORDER BY o.started_at DESC LIMIT 1`);
  const insertOccurrence = db.prepare(
    "INSERT INTO occurrences (meeting_id, kind, started_at) VALUES (?, ?, ?) RETURNING id",
  );
  const insertSession = db.prepare(
    "INSERT INTO sessions (meeting_id, occurrence_id, started_at) VALUES (?, ?, ?) RETURNING id",
  );
  const attach = db.prepare(`UPDATE occurrences SET meeting_id = ?, kind = ?, started_at = ?
    WHERE id = ? AND deleted_at IS NULL AND meeting_id = ?
    AND NOT EXISTS (SELECT 1 FROM sessions WHERE occurrence_id = occurrences.id)`);
  const removePlaceholder = db.prepare(`DELETE FROM meetings WHERE id = ?
    AND NOT EXISTS (SELECT 1 FROM occurrences WHERE meeting_id = meetings.id)`);
  const upsertSpeaker = db.prepare(`
    INSERT INTO speakers (id, name, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at
    WHERE excluded.name <> ''`);
  const upsertCaption = db.prepare(`
    INSERT INTO captions (session_id, source_id, speaker_id, text, started_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id, source_id) DO UPDATE SET
      speaker_id = excluded.speaker_id, text = excluded.text, updated_at = excluded.updated_at`);
  const closeSession = db.prepare(
    "UPDATE sessions SET ended_at = ?, end_reason = ? WHERE id = ? AND ended_at IS NULL",
  );
  const closeGaps = db.prepare(
    "UPDATE session_gaps SET ended_at = MAX(started_at, ?) WHERE session_id = ? AND ended_at IS NULL",
  );
  const insertGap = db.prepare(
    "INSERT INTO session_gaps (session_id, kind, started_at) VALUES (?, ?, ?) RETURNING *",
  );
  const closeGapRow = db.prepare(
    "UPDATE session_gaps SET ended_at = MAX(started_at, ?) WHERE id = ? AND ended_at IS NULL",
  );
  const sessionById = db.prepare(`SELECT ${SESSION_COLUMNS} FROM sessions s WHERE s.id = ?`);
  const meetingById = db.prepare("SELECT id, title FROM meetings WHERE id = ?");
  const captionsOf = db.prepare(`
    SELECT c.session_id, c.source_id, c.text, c.started_at, c.updated_at, c.speaker_id, p.name AS speaker
    FROM captions c JOIN speakers p ON p.id = c.speaker_id
    WHERE c.session_id = ? ORDER BY c.started_at, c.id`);

  const liveOccurrences = db.prepare(`
    SELECT ${OCCURRENCE_COLUMNS} FROM occurrences o JOIN meetings m ON m.id = o.meeting_id
    WHERE o.deleted_at IS NULL AND (? IS NULL OR o.meeting_id = ?)
    ORDER BY o.started_at DESC, o.id DESC`);
  const occurrenceById = db.prepare(`
    SELECT ${OCCURRENCE_COLUMNS} FROM occurrences o JOIN meetings m ON m.id = o.meeting_id
    WHERE o.id = ? AND o.deleted_at IS NULL`);
  const sessionsOf = db.prepare(
    `SELECT ${SESSION_COLUMNS} FROM sessions s WHERE s.occurrence_id = ? ORDER BY s.started_at, s.id`,
  );
  const speakersOf = db.prepare(`
    SELECT c.speaker_id AS key, p.name, COUNT(*) AS lines
    FROM captions c
    JOIN sessions s ON s.id = c.session_id
    JOIN speakers p ON p.id = c.speaker_id
    WHERE s.occurrence_id = ?
    GROUP BY c.speaker_id ORDER BY MIN(c.id)`);
  const captionsOfOccurrence = db.prepare(`
    SELECT c.session_id, c.source_id, c.text, c.started_at, c.updated_at, c.speaker_id, p.name AS speaker
    FROM captions c
    JOIN sessions s ON s.id = c.session_id
    JOIN speakers p ON p.id = c.speaker_id
    WHERE s.occurrence_id = ? ORDER BY s.started_at, s.id, c.started_at, c.id`);
  const gapsOfOccurrence = db.prepare(`
    SELECT g.* FROM session_gaps g JOIN sessions s ON s.id = g.session_id
    WHERE s.occurrence_id = ? ORDER BY g.started_at, g.id`);
  const setTitle = db.prepare("UPDATE occurrences SET title = ? WHERE id = ?");
  const legacyRestriction = db.prepare(
    "SELECT 1 FROM occurrences WHERE id = ? AND confidential = 1",
  );
  const restrictedSeries = db.prepare(
    "SELECT 1 FROM occurrences WHERE meeting_id = ? AND deleted_at IS NULL AND confidential = 1 LIMIT 1",
  );

  function toOccurrence(row: OccurrenceRow): Occurrence {
    const sessions = (sessionsOf.all(row.id) as SessionRow[]).map(toSession);
    const running = sessions.some((session) => session.endedAt === null);
    return {
      id: row.id,
      meetingId: row.meeting_id,
      kind: sessions.length ? row.kind : "empty",
      title: row.title,
      startedAt: row.started_at,
      endedAt: running
        ? null
        : Math.max(row.started_at, ...sessions.map((session) => session.endedAt!)),
      captionCount: sessions.reduce((sum, session) => sum + session.captionCount, 0),
      sessions,
      speakers: speakersOf.all(row.id) as OccurrenceSpeaker[],
    };
  }

  function start(meeting: Meeting, at: number, kind: OccurrenceKind, emptyId?: number) {
    upsertMeeting.run(meeting.id, meeting.title, at, at);
    let occurrenceId = emptyId;
    if (occurrenceId !== undefined) {
      const empty = occurrenceById.get(occurrenceId) as OccurrenceRow | null;
      if (
        !empty ||
        !empty.meeting_id.startsWith("empty:") ||
        !attach.run(meeting.id, kind, at, occurrenceId, empty.meeting_id).changes
      )
        throw new Error("This workspace item is no longer empty.");
      removePlaceholder.run(empty.meeting_id);
    } else {
      const last = lastOccurrence.get(at, meeting.id) as
        { id: number; ended_at: number } | undefined;
      occurrenceId =
        last && at - last.ended_at <= SAME_SITTING_MS
          ? last.id
          : (insertOccurrence.get(meeting.id, kind, at) as { id: number }).id;
    }
    const { id } = insertSession.get(meeting.id, occurrenceId, at) as { id: number };
    return toSession(sessionById.get(id) as SessionRow);
  }

  function save(sessionId: number, caption: Caption) {
    const key = speakerKey(caption);
    upsertSpeaker.run(key, caption.speaker, caption.at);
    upsertCaption.run(
      sessionId,
      caption.id,
      key,
      caption.text,
      caption.startedAt ?? caption.at,
      caption.at,
    );
  }

  return {
    async importTranscript(title, cues, emptyId) {
      return db.transaction(() => {
        const end = Date.now();
        const startAt = end - cues.reduce((max, cue) => Math.max(max, cue.end), 0);
        const session = start(
          { id: `import:${crypto.randomUUID()}`, title },
          startAt,
          "meeting",
          emptyId,
        );
        for (const [index, cue] of cues.entries()) {
          save(session.id, {
            id: `cue-${index + 1}`,
            speaker: cue.speaker,
            speakerId: "",
            text: cue.text,
            startedAt: startAt + cue.start,
            at: startAt + cue.end,
          });
        }
        closeSession.run(end, "ended", session.id);
        return session.occurrenceId;
      })();
    },
    async createEmpty(at) {
      return db.transaction(() => {
        const key = `empty:${crypto.randomUUID()}`;
        upsertMeeting.run(key, "Untitled item", at, at);
        const { id } = insertOccurrence.get(key, "meeting", at) as { id: number };
        return toOccurrence(occurrenceById.get(id) as OccurrenceRow);
      })();
    },
    async startSession(meeting: Meeting, at, kind = "meeting", emptyId) {
      return db.transaction(() => start(meeting, at, kind, emptyId))();
    },

    async saveCaption(sessionId, caption) {
      save(sessionId, caption);
    },

    async endSession(sessionId, at, reason) {
      closeGaps.run(at, sessionId);
      closeSession.run(at, reason, sessionId);
    },

    async openGap(sessionId, kind, at) {
      return toGap(insertGap.get(sessionId, kind, at) as GapRow);
    },

    async closeGap(gapId, at) {
      closeGapRow.run(at, gapId);
    },

    async listOccurrences({ meetingId } = {}) {
      const id = meetingId ?? null;
      return (liveOccurrences.all(id, id) as OccurrenceRow[]).map(toOccurrence);
    },

    async getOccurrence(id): Promise<OccurrenceTranscript | undefined> {
      const row = occurrenceById.get(id) as OccurrenceRow | null;
      if (!row) return undefined;
      return {
        occurrence: toOccurrence(row),
        captions: (captionsOfOccurrence.all(id) as CaptionRow[]).map((line): OccurrenceCaption => ({
          ...toCaption(line),
          sessionId: line.session_id,
        })),
        gaps: (gapsOfOccurrence.all(id) as GapRow[]).map(toGap),
      };
    },

    async hasLegacyRestriction(scope) {
      return "occurrenceId" in scope
        ? !!legacyRestriction.get(scope.occurrenceId)
        : !!restrictedSeries.get(scope.meetingId);
    },

    async updateOccurrence(id, { title }) {
      setTitle.run(title.trim() || null, id);
      const row = occurrenceById.get(id) as OccurrenceRow | null;
      return row ? toOccurrence(row) : undefined;
    },

    async getSession(sessionId): Promise<SessionTranscript | undefined> {
      const row = sessionById.get(sessionId) as SessionRow | null;
      if (!row) return undefined;
      return {
        session: toSession(row),
        meeting: meetingById.get(row.meeting_id) as Meeting,
        captions: (captionsOf.all(sessionId) as CaptionRow[]).map(toCaption),
      };
    },
  };
}
