import type { PocStore } from "@app/contracts";
import type { Database } from "bun:sqlite";

export const notePocSchema = `
  ALTER TABLE pocs ALTER COLUMN occurrence_id DROP NOT NULL;
  ALTER TABLE pocs ADD COLUMN draft TEXT CHECK (draft IS NULL OR json_valid(draft));
  ALTER TABLE poc_versions ADD COLUMN pins TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(pins));
  CREATE TABLE poc_note_preference (id INTEGER PRIMARY KEY CHECK(id = 1), enabled INTEGER NOT NULL);
  CREATE TABLE poc_note_builds (note_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL UNIQUE);
  CREATE TABLE poc_note_dismissals (
    note_id TEXT NOT NULL, pin_id TEXT NOT NULL, poc_id INTEGER NOT NULL REFERENCES pocs(id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, pin_id, poc_id)
  );
  CREATE TABLE poc_comparisons (
    note_id TEXT NOT NULL, pin_id TEXT NOT NULL,
    version_id INTEGER NOT NULL REFERENCES poc_versions(id) ON DELETE CASCADE,
    verdict TEXT NOT NULL, discussion TEXT,
    PRIMARY KEY (note_id, pin_id, version_id)
  );
`;

type Commands = Pick<
  PocStore,
  | "noteOptions"
  | "setNoteAutomatic"
  | "automaticNotesSince"
  | "claimNoteBuild"
  | "dismissMatch"
  | "saveComparison"
>;
type Comparison = Parameters<Commands["saveComparison"]>[0];

export function notePocCommands(db: Database): Commands {
  const enabled = db.prepare("SELECT enabled FROM poc_note_preference WHERE enabled > 0");
  const set = db.prepare("INSERT OR REPLACE INTO poc_note_preference VALUES (1, ?)");
  const claim = db.prepare(`INSERT OR IGNORE INTO poc_note_builds
    SELECT ?, ? FROM poc_note_preference WHERE enabled > 0`);
  const dismissed = db.prepare(
    "SELECT pin_id AS pinId, poc_id AS pocId FROM poc_note_dismissals WHERE note_id = ?",
  );
  const dismiss = db.prepare("INSERT OR IGNORE INTO poc_note_dismissals VALUES (?, ?, ?)");
  const comparisons =
    db.prepare(`SELECT pin_id AS pinId, version_id AS versionId, verdict, discussion
    FROM poc_comparisons WHERE note_id = ? ORDER BY rowid DESC`);
  const save = db.prepare("INSERT OR REPLACE INTO poc_comparisons VALUES (?, ?, ?, ?, ?)");
  return {
    async noteOptions(noteId) {
      const rows = comparisons.all(noteId) as (Pick<
        Comparison,
        "pinId" | "versionId" | "verdict"
      > & { discussion: string | null })[];
      return {
        automatic: !!enabled.get(),
        dismissed: dismissed.all(noteId) as { pinId: string; pocId: number }[],
        comparisons: rows.map(({ discussion, ...row }) => ({
          noteId,
          ...row,
          discussion: discussion ? JSON.parse(discussion) : undefined,
        })),
      };
    },
    async setNoteAutomatic(on) {
      set.run(on ? Date.now() : 0);
    },
    async automaticNotesSince() {
      return (enabled.get() as { enabled: number } | null)?.enabled ?? null;
    },
    async claimNoteBuild(noteId, fingerprint) {
      return claim.run(noteId, fingerprint).changes === 1;
    },
    async dismissMatch(noteId, pinId, pocId) {
      dismiss.run(noteId, pinId, pocId);
    },
    async saveComparison({ noteId, pinId, versionId, verdict, discussion }) {
      save.run(noteId, pinId, versionId, verdict, discussion ? JSON.stringify(discussion) : null);
    },
  };
}
