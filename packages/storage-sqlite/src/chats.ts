import type { ChatStore, StoredChatMessage } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate, type Migration } from "@app/storage-sqlite/database";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

/** Append a step to change the schema; never edit one that has shipped. */
export const chatsMigration: Migration = {
  module: "chats",
  steps: [
    `
    CREATE TABLE chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
      account TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX chat_messages_by_occurrence ON chat_messages(occurrence_id, account, id);
    `,
    `ALTER TABLE chat_messages ADD COLUMN model TEXT;
     ALTER TABLE chat_messages ADD COLUMN thread TEXT;`,
  ],
};

/** Keeps each occurrence's chat in the shared database, one conversation per account. */
export function chatsSqlite(db: Database): ChatStore {
  migrate(db, transcriptsMigration);
  migrate(db, chatsMigration);

  const COLUMNS = "id, role, text, created_at AS at, model, thread";
  const select = db.prepare(
    `SELECT ${COLUMNS} FROM chat_messages WHERE occurrence_id = ? AND account = ? ORDER BY id`,
  );
  const insert = db.prepare(`
    INSERT INTO chat_messages (occurrence_id, account, role, text, created_at, model, thread)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`);
  const accounts = db.prepare(
    "SELECT DISTINCT account FROM chat_messages WHERE occurrence_id = ? AND (? IS NULL OR account = ?)",
  );
  const remove = db.prepare(
    "DELETE FROM chat_messages WHERE occurrence_id = ? AND (? IS NULL OR account = ?)",
  );

  return {
    async list(occurrenceId, account) {
      return select.all(occurrenceId, account) as StoredChatMessage[];
    },

    async add(occurrenceId, account, { role, text, at, model, thread }) {
      return insert.get(
        occurrenceId,
        account,
        role,
        text,
        at,
        model ?? null,
        thread ?? null,
      ) as StoredChatMessage;
    },

    async clear(occurrenceId, account) {
      const only = account ?? null;
      const found = accounts.all(occurrenceId, only, only) as { account: string }[];
      remove.run(occurrenceId, only, only);
      return found.map((row) => row.account);
    },
  };
}
