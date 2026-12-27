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
