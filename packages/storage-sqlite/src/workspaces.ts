import type { Workspace, WorkspaceStore } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate, type Migration } from "./database";
import { transcriptsMigration } from "./transcripts-schema";

/** Append a step to change the schema; never edit one that has shipped. */
export const workspacesMigration: Migration = {
  module: "workspaces",
  steps: [
    `
    CREATE TABLE workspaces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    `,
    `
    CREATE TABLE workspace_meetings (
      workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (workspace_id, occurrence_id)
    );
    `,
  ],
};

type Row = { id: number; title: string; created_at: number; updated_at: number };

/** Keeps workspaces in the shared database. */
export function workspacesSqlite(db: Database): WorkspaceStore {
  // A workspace points at occurrences, so the transcripts tables come first.
  migrate(db, transcriptsMigration);
  migrate(db, workspacesMigration);

  const selectAll = db.prepare("SELECT * FROM workspaces ORDER BY updated_at DESC, id DESC");
  const selectOne = db.prepare("SELECT * FROM workspaces WHERE id = ?");
  const insert = db.prepare(
    "INSERT INTO workspaces (title, created_at, updated_at) VALUES (?, ?, ?)",
  );
  const update = db.prepare("UPDATE workspaces SET title = ?, updated_at = ? WHERE id = ?");
  const touch = db.prepare("UPDATE workspaces SET updated_at = ? WHERE id = ?");
  const deleteRow = db.prepare("DELETE FROM workspaces WHERE id = ?");
  const meetingsOf = db.prepare(`
    SELECT w.occurrence_id AS id FROM workspace_meetings w
    JOIN occurrences o ON o.id = w.occurrence_id AND o.deleted_at IS NULL
    WHERE w.workspace_id = ? ORDER BY w.added_at DESC, o.id DESC`);
  const link = db.prepare(`
    INSERT OR IGNORE INTO workspace_meetings (workspace_id, occurrence_id, added_at)
    SELECT ?, id, ? FROM occurrences WHERE id = ?`);
  const unlink = db.prepare(
    "DELETE FROM workspace_meetings WHERE workspace_id = ? AND occurrence_id = ?",
  );

  const toWorkspace = (row: Row): Workspace => ({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    occurrenceIds: (meetingsOf.all(row.id) as { id: number }[]).map((meeting) => meeting.id),
  });

  const find = (id: number) => {
    const row = selectOne.get(id) as Row | null;
    return row ? toWorkspace(row) : undefined;
  };

  return {
    async list() {
      return (selectAll.all() as Row[]).map(toWorkspace);
    },

    async get(id) {
      return find(id);
    },

    async create(title) {
      const now = Date.now();
      const { lastInsertRowid } = insert.run(title, now, now);
      return find(Number(lastInsertRowid))!;
    },

    async rename(id, title) {
      update.run(title, Date.now(), id);
      return find(id);
    },

    async remove(id) {
      deleteRow.run(id);
    },

    async addMeeting(id, occurrenceId) {
      if (!find(id)) return undefined;
      link.run(id, Date.now(), occurrenceId);
      touch.run(Date.now(), id);
      return find(id);
    },

    async removeMeeting(id, occurrenceId) {
      unlink.run(id, occurrenceId);
      touch.run(Date.now(), id);
      return find(id);
    },
  };
}
