import type { ModelProfile, ModelStore, ModelUse } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate } from "@app/storage-sqlite/database";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

export function agentModelsSqlite(db: Database): ModelStore {
  migrate(db, transcriptsMigration);
  migrate(db, {
    module: "agent_models",
    steps: [
      `
      CREATE TABLE agent_models (
        account TEXT PRIMARY KEY, revision INTEGER NOT NULL, choices TEXT NOT NULL
      );
      CREATE TABLE agent_model_activity (
        account TEXT NOT NULL, role TEXT NOT NULL, model TEXT, source TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY(account, role)
      );
    `,
      `CREATE TABLE occurrence_models (
       occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
       account TEXT NOT NULL, revision INTEGER NOT NULL, choices TEXT NOT NULL,
       PRIMARY KEY(occurrence_id, account)
     );
     INSERT INTO occurrence_models
       SELECT o.id, a.account, a.revision, a.choices FROM occurrences o CROSS JOIN agent_models a;
     CREATE TABLE occurrence_model_activity (
       occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
       account TEXT NOT NULL, role TEXT NOT NULL, model TEXT, source TEXT NOT NULL, at INTEGER NOT NULL,
       PRIMARY KEY(occurrence_id, account, role)
     );`,
    ],
  });
  const exists = db.prepare("SELECT 1 FROM occurrences WHERE id=? AND deleted_at IS NULL");
  const get = db.prepare(
    "SELECT revision, choices FROM occurrence_models WHERE account = ? AND occurrence_id=?",
  );
  const insert = db.prepare("INSERT OR IGNORE INTO occurrence_models VALUES (?, ?, 1, ?)");
  const update = db.prepare(
    "UPDATE occurrence_models SET choices = ?, revision = revision + 1 WHERE account = ? AND occurrence_id=? AND revision = ?",
  );
  const record = db.prepare(
    "INSERT OR REPLACE INTO occurrence_model_activity VALUES (?, ?, ?, ?, ?, ?)",
  );
  const recent = db.prepare(
    "SELECT role, model, source, at FROM occurrence_model_activity WHERE account = ? AND occurrence_id=? ORDER BY at DESC",
  );
  return {
    exists(id) {
      return !!exists.get(id);
    },
    get(account, id) {
      const row = get.get(account, id) as { revision: number; choices: string } | null;
      if (!row) return { revision: 0, workspace: null, overrides: {} };
      return { ...JSON.parse(row.choices), revision: row.revision } as ModelProfile;
    },
    save(account, id, { workspace, overrides, revision }) {
      const value = JSON.stringify({ workspace, overrides });
      return (
        (revision === 0 ? insert.run(id, account, value) : update.run(value, account, id, revision))
          .changes === 1
      );
    },
    record(account, id, { role, model, source, at }) {
      record.run(id, account, role, model, source, at);
    },
    recent(account, id) {
      return recent.all(account, id) as ModelUse[];
    },
  };
}
