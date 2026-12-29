import {
  outcomeOf,
  type Poc,
  type PocBrief,
  type PocReference,
  type PocState,
  type PocStore,
  type PocSuggestion,
  type PocVersion,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate, type Migration } from "@app/storage-sqlite/database";
import { graphMigration } from "@app/storage-sqlite/graph-schema";
import { inTransaction } from "@app/storage-sqlite/graph-statements";
import { notePocSchema } from "@app/storage-sqlite/poc-notes";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

/** Append a step to change the schema; never edit one that has shipped. */
export const pocsMigration: Migration = {
  module: "pocs",
  steps: [
    `
    CREATE TABLE pocs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      why TEXT NOT NULL,
      origin TEXT NOT NULL CHECK (origin IN ('asked', 'automatic')),
      state TEXT NOT NULL CHECK (state IN (
        'queued', 'briefing', 'building', 'checking', 'testing', 'repairing', 'ready', 'failed', 'cancelled')),
      error TEXT,
      moved INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX pocs_by_occurrence ON pocs(occurrence_id, id);

    CREATE TABLE poc_ideas (
      poc_id INTEGER NOT NULL REFERENCES pocs(id) ON DELETE CASCADE,
      root_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (poc_id, root_id)
    );
    CREATE INDEX poc_ideas_by_root ON poc_ideas(root_id);

    CREATE TABLE poc_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      poc_id INTEGER NOT NULL REFERENCES pocs(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      request TEXT,
      brief TEXT NOT NULL CHECK (json_valid(brief)),
      html TEXT NOT NULL,
      model TEXT,
      duration_ms INTEGER,
      state TEXT NOT NULL CHECK (state IN ('testing', 'ready', 'failed')),
      created_at INTEGER NOT NULL,
      UNIQUE (poc_id, version)
    );

    CREATE TABLE poc_references (
      version_id INTEGER NOT NULL REFERENCES poc_versions(id) ON DELETE CASCADE,
      ref TEXT NOT NULL,
      session_id INTEGER NOT NULL,
      source_id TEXT NOT NULL,
      PRIMARY KEY (version_id, ref),
      FOREIGN KEY (session_id, source_id) REFERENCES captions(session_id, source_id) ON DELETE CASCADE
    );
    CREATE INDEX poc_references_by_line ON poc_references(session_id, source_id);

    CREATE TABLE poc_suggestions (
      occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
      root_id TEXT NOT NULL,
      verdict TEXT NOT NULL CHECK (verdict IN ('strong', 'possible', 'no')),
      why TEXT NOT NULL,
      PRIMARY KEY (occurrence_id, root_id)
    );
    `,
    notePocSchema,
    `
    ALTER TABLE poc_suggestions ADD COLUMN context TEXT CHECK(context IS NULL OR json_valid(context));
    ALTER TABLE poc_suggestions ADD COLUMN edit TEXT CHECK(edit IS NULL OR json_valid(edit));
    ALTER TABLE poc_versions ADD COLUMN snapshot TEXT CHECK(snapshot IS NULL OR json_valid(snapshot));
    CREATE UNIQUE INDEX poc_note_ideas ON poc_suggestions(occurrence_id, json_extract(context, '$.fingerprint'));
    `,
  ],
};

type PocRow = {
  id: number;
  occurrence_id: number | null;
  draft: string | null;
  title: string;
  why: string;
  origin: Poc["origin"];
  state: PocState;
  error: string | null;
  moved: number;
  created_at: number;
  updated_at: number;
};

type VersionRow = {
  id: number;
  poc_id: number;
  version: number;
  request: string | null;
  pins: string;
  snapshot: string | null;
  brief: string;
  model: string | null;
  duration_ms: number | null;
  state: PocVersion["state"];
  created_at: number;
};

const VERSION_COLUMNS =
  "id, poc_id, version, request, brief, pins, snapshot, model, duration_ms, state, created_at";

/** Keeps prototypes and their versions in the shared database. */
export function pocsSqlite(db: Database): PocStore {
  // A prototype points at an occurrence, its lines and the ideas behind it.
  migrate(db, transcriptsMigration);
  migrate(db, graphMigration);
  migrate(db, pocsMigration);

  const VISIBLE =
    "(p.occurrence_id IS NULL OR p.occurrence_id IN (SELECT id FROM occurrences WHERE deleted_at IS NULL))";
  const selectAll = db.prepare(
    `SELECT p.* FROM pocs p WHERE (? IS NULL OR p.occurrence_id = ?) AND ${VISIBLE} ORDER BY p.id DESC`,
  );
  const nextTest = db.prepare(`
    SELECT p.id, p.title, v.id AS versionId, v.version
    FROM pocs p LEFT JOIN poc_versions v ON v.poc_id = p.id AND p.state = 'testing' AND v.state = 'testing'
    WHERE p.state NOT IN ('ready', 'failed', 'cancelled') AND ${VISIBLE}
    ORDER BY v.id IS NULL, p.id DESC, v.version DESC LIMIT 1`);
  const selectOne = db.prepare(`SELECT p.* FROM pocs p WHERE p.id = ? AND ${VISIBLE}`);
  const selectUnfinished = db.prepare(`
    SELECT * FROM pocs
    WHERE state NOT IN ('ready', 'failed', 'cancelled', 'testing') ORDER BY id`);
  const insert = db.prepare(`
    INSERT INTO pocs (occurrence_id, title, why, origin, state, created_at, updated_at, draft)
    VALUES (?, ?, ?, ?, 'queued', ?, ?, ?) RETURNING id`);
  const save = db.prepare(
    "UPDATE pocs SET title = ?, why = ?, state = ?, error = ?, moved = ?, updated_at = ? WHERE id = ?",
  );
  const deleteRow = db.prepare("DELETE FROM pocs WHERE id = ?");
  const ideasOf = db.prepare("SELECT root_id FROM poc_ideas WHERE poc_id = ? ORDER BY position");
  const insertIdea = db.prepare(`
    INSERT OR IGNORE INTO poc_ideas (poc_id, root_id, position)
    VALUES (?1, ?2, (SELECT COUNT(*) FROM poc_ideas WHERE poc_id = ?1))`);
  const ideaStatus = db.prepare(`
    SELECT n.status, n.deleted_at FROM graph_nodes n JOIN graphs g ON g.id = n.graph_id
    WHERE n.root_id = ? AND g.state = 'current' AND n.merged_into IS NULL
    ORDER BY n.deleted_at IS NOT NULL LIMIT 1`);
  const versionsOf = db.prepare(
    `SELECT ${VERSION_COLUMNS} FROM poc_versions WHERE poc_id = ? ORDER BY version DESC`,
  );
  const versionById = db.prepare(`SELECT ${VERSION_COLUMNS} FROM poc_versions WHERE id = ?`);
  const insertVersion = db.prepare(`
    INSERT INTO poc_versions (poc_id, version, request, brief, html, model, duration_ms, state, created_at, pins, snapshot)
    VALUES (?1, (SELECT COALESCE(MAX(version), 0) + 1 FROM poc_versions WHERE poc_id = ?1),
      ?2, ?3, ?4, ?5, ?6, 'testing', ?7, ?8, ?9) RETURNING id`);
  const setVersion = db.prepare("UPDATE poc_versions SET state = ? WHERE id = ?");
  const htmlOf = db.prepare("SELECT html FROM poc_versions WHERE id = ?");
  const referencesOf = db.prepare(
    "SELECT ref, session_id, source_id FROM poc_references WHERE version_id = ? ORDER BY rowid",
  );
  const insertReference = db.prepare(`
    INSERT OR IGNORE INTO poc_references (version_id, ref, session_id, source_id)
    SELECT ?, ?, session_id, source_id FROM captions WHERE session_id = ? AND source_id = ?`);
  const selectSuggestions = db.prepare(
    `SELECT root_id, verdict, why, context, edit FROM poc_suggestions WHERE occurrence_id = ?
     AND occurrence_id IN (SELECT id FROM occurrences WHERE deleted_at IS NULL) ORDER BY rowid`,
  );
  const upsertSuggestion = db.prepare(`
    INSERT INTO poc_suggestions (occurrence_id, root_id, verdict, why, context)
    SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (
      SELECT 1 FROM poc_suggestions WHERE occurrence_id=?1 AND root_id<>?2
      AND json_extract(context,'$.fingerprint')=json_extract(?5,'$.fingerprint'))
    ON CONFLICT(occurrence_id, root_id) DO UPDATE SET
      verdict = excluded.verdict, why = excluded.why, context = excluded.context`);
  const editSuggestion = db.prepare(
    "UPDATE poc_suggestions SET edit=? WHERE occurrence_id=? AND root_id=?",
  );

  const toVersion = (row: VersionRow): PocVersion => ({
    id: row.id,
    pocId: row.poc_id,
    version: row.version,
    request: row.request,
    brief: JSON.parse(row.brief) as PocBrief,
    ...(row.snapshot && { snapshot: JSON.parse(row.snapshot) as PocVersion["snapshot"] }),
    pins: JSON.parse(row.pins) as PocVersion["pins"],
    references: (
      referencesOf.all(row.id) as { ref: string; session_id: number; source_id: string }[]
    ).map((item): PocReference => ({
      ref: item.ref,
      sessionId: item.session_id,
      captionId: item.source_id,
    })),
    model: row.model,
    durationMs: row.duration_ms,
    state: row.state,
    createdAt: row.created_at,
  });

  function toPoc(row: PocRow): Poc {
    const ideas = (ideasOf.all(row.id) as { root_id: string }[]).map((idea) => idea.root_id);
    const idea = ideas[0]
      ? (ideaStatus.get(ideas[0]) as { status: string; deleted_at: number | null } | null)
      : null;
    return {
      id: row.id,
      occurrenceId: row.occurrence_id,
      draft: row.draft ? (JSON.parse(row.draft) as Poc["draft"]) : null,
      title: row.title,
      why: row.why,
      origin: row.origin,
      state: row.state,
      error: row.error,
      ideas,
      ideaOutcome: idea ? (idea.deleted_at === null ? outcomeOf(idea.status) : "dropped") : null,
      moved: row.moved === 1,
      versions: (versionsOf.all(row.id) as VersionRow[]).map(toVersion),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  const find = (id: number) => {
    const row = selectOne.get(id) as PocRow | null;
    return row ? toPoc(row) : undefined;
  };

  return {
    async list({ occurrenceId } = {}) {
      const only = occurrenceId ?? null;
      return (selectAll.all(only, only) as PocRow[]).map(toPoc);
    },

    async testQueue() {
      const job = nextTest.get() as {
        id: number;
        title: string;
        versionId: number | null;
        version: number | null;
      } | null;
      return {
        active: !!job,
        waiting:
          job && job.versionId !== null && job.version !== null
            ? { id: job.id, title: job.title, versionId: job.versionId, version: job.version }
            : null,
      };
    },

    async get(id) {
      return find(id);
    },

    async create({ occurrenceId, title, why, origin, ideas, draft }) {
      if (occurrenceId === null && !draft?.pins.length) throw new Error("Missing note source");
      return inTransaction(db, () => {
        const now = Date.now();
        const { id } = insert.get(
          occurrenceId,
          title,
          why,
          origin,
          now,
          now,
          draft ? JSON.stringify(draft) : null,
        ) as { id: number };
        for (const idea of ideas) insertIdea.run(id, idea);
        return find(id)!;
      });
    },

    async update(id, changes) {
      const row = selectOne.get(id) as PocRow | null;
      if (!row) return undefined;
      save.run(
        changes.title ?? row.title,
        changes.why ?? row.why,
        changes.state ?? row.state,
        changes.error === undefined ? row.error : changes.error,
        changes.moved === undefined ? row.moved : Number(changes.moved),
        Date.now(),
        id,
      );
      return find(id);
    },

    async addIdea(id, rootId) {
      insertIdea.run(id, rootId);
    },

    async addVersion({
      pocId,
      request,
      brief,
      references,
      html,
      model,
      durationMs,
      pins = [],
      snapshot,
    }) {
      return inTransaction(db, () => {
        const { id } = insertVersion.get(
          pocId,
          request,
          JSON.stringify(brief),
          html,
          model,
          durationMs,
          Date.now(),
          JSON.stringify(pins),
          snapshot ? JSON.stringify(snapshot) : null,
        ) as { id: number };
        for (const { ref, sessionId, captionId } of references) {
          insertReference.run(id, ref, sessionId, captionId);
        }
        return toVersion(versionById.get(id) as VersionRow);
      });
    },

    async setVersionState(versionId, state) {
      setVersion.run(state, versionId);
    },

    async html(versionId) {
      return (htmlOf.get(versionId) as { html: string } | null)?.html;
    },

    async remove(id) {
      deleteRow.run(id);
    },

    async unfinished() {
      return (selectUnfinished.all() as PocRow[]).map(toPoc);
    },

    async suggestions(occurrenceId) {
      const rows = selectSuggestions.all(occurrenceId) as {
        root_id: string;
        verdict: PocSuggestion["verdict"];
        why: string;
        context: string | null;
        edit: string | null;
      }[];
      return rows.map(({ root_id, verdict, why, context, edit }) => ({
        occurrenceId,
        rootId: root_id,
        verdict,
        why,
        ...(context && { context: JSON.parse(context) as PocSuggestion["context"] }),
        ...(edit && { edit: JSON.parse(edit) as PocSuggestion["edit"] }),
      }));
    },

    async saveSuggestion({ occurrenceId, rootId, verdict, why, context }) {
      upsertSuggestion.run(
        occurrenceId,
        rootId,
        verdict,
        why,
        context ? JSON.stringify(context) : null,
      );
    },
    async editSuggestion(occurrenceId, rootId, edit) {
      if (!editSuggestion.run(JSON.stringify(edit), occurrenceId, rootId).changes)
        throw new Error("Idea not found in this meeting");
    },
  };
}
