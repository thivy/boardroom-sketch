import {
  DEFAULT_MODEL,
  isAuto,
  agentRoles,
  type ModelChoices,
  type ModelProfile,
  type ModelStore,
  type ModelUse,
} from "@app/contracts";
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
      `CREATE TABLE home_models (
        account TEXT PRIMARY KEY, revision INTEGER NOT NULL, choices TEXT NOT NULL
      );
      CREATE TABLE inherited_models (
        occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
        account TEXT NOT NULL, choices TEXT NOT NULL, PRIMARY KEY (occurrence_id,account)
      );
      CREATE TRIGGER inherit_models AFTER INSERT ON occurrences BEGIN
        INSERT INTO inherited_models SELECT NEW.id,account,choices FROM home_models;
      END;
      ALTER TABLE occurrence_model_activity ADD COLUMN effort TEXT;`,
    ],
  });
  const exists = db.prepare("SELECT 1 FROM occurrences WHERE id=? AND deleted_at IS NULL");
  const home = db.prepare<{ revision: number; choices: string }, [string]>(
    "SELECT revision,choices FROM home_models WHERE account=?",
  );
  const inherited = db.prepare<{ choices: string }, [string, number]>(
    "SELECT choices FROM inherited_models WHERE account=? AND occurrence_id=?",
  );
  const insertHome = db.prepare("INSERT OR IGNORE INTO home_models VALUES (?,1,?)");
  const updateHome = db.prepare(
    "UPDATE home_models SET choices=?,revision=revision+1 WHERE account=? AND revision=?",
  );
  const get = db.prepare(
    "SELECT revision, choices FROM occurrence_models WHERE account = ? AND occurrence_id=?",
  );
  const insert = db.prepare("INSERT OR IGNORE INTO occurrence_models VALUES (?, ?, 1, ?)");
  const update = db.prepare(
    "UPDATE occurrence_models SET choices = ?, revision = revision + 1 WHERE account = ? AND occurrence_id=? AND revision = ?",
  );
  const record = db.prepare(
    "INSERT OR REPLACE INTO occurrence_model_activity VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const recent = db.prepare(
    "SELECT role, model, source, at, effort FROM occurrence_model_activity WHERE account = ? AND occurrence_id=? ORDER BY at DESC",
  );
  return {
    exists(id) {
      return !!exists.get(id);
    },
    get(account, id) {
      if (id === null) {
        const saved = home.get(account);
        return saved
          ? { ...(JSON.parse(saved.choices) as ModelChoices), revision: saved.revision }
          : { revision: 0, workspace: DEFAULT_MODEL, overrides: {} };
      }
      const parent = inherited.get(account, id);
      const row = get.get(account, id) as { revision: number; choices: string } | null;
      const profile: ModelProfile = {
        ...(row ? JSON.parse(row.choices) : { workspace: null, overrides: {} }),
        revision: row?.revision ?? 0,
      };
      if (parent) profile.inherited = JSON.parse(parent.choices);
      if (profile.workspace && isAuto(profile.workspace)) profile.workspace = null;
      for (const role of agentRoles) {
        const model = profile.overrides[role];
        if (!model || isAuto(model)) delete profile.overrides[role];
      }
      return profile;
    },
    save(account, id, { workspace, overrides, revision, effort, efforts }) {
      const value = JSON.stringify({ workspace, overrides, effort, efforts });
      if (id === null)
        return (
          (revision === 0
            ? insertHome.run(account, value)
            : updateHome.run(value, account, revision)
          ).changes === 1
        );
      return (
        (revision === 0 ? insert.run(id, account, value) : update.run(value, account, id, revision))
          .changes === 1
      );
    },
    record(account, id, { role, model, source, at, effort }) {
      record.run(id, account, role, model, source, at, effort ?? null);
    },
    recent(account, id) {
      return recent.all(account, id) as ModelUse[];
    },
  };
}
