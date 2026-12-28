import type {
  NoteImage,
  NoteLink,
  VisualNote,
  VisualNoteStore,
  VisualSceneStore,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate } from "@app/storage-sqlite/database";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

export function visualNotesSqlite(db: Database): VisualNoteStore & VisualSceneStore {
  migrate(db, transcriptsMigration);
  // The first visual-notes migration references the legacy tables. Keep existing data intact.
  migrate(db, {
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
  });
  migrate(db, {
    module: "visual-notes",
    steps: [
      `
      CREATE TABLE visual_notes (
        id TEXT PRIMARY KEY, revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
        body TEXT NOT NULL CHECK(json_valid(body))
      );
      CREATE TABLE visual_images (
        id TEXT PRIMARY KEY, note_id TEXT NOT NULL REFERENCES visual_notes(id) ON DELETE CASCADE,
        image BLOB NOT NULL, thumbnail BLOB NOT NULL
      );
      CREATE INDEX visual_images_note ON visual_images(note_id);
      CREATE TABLE visual_folders (
        note_id TEXT NOT NULL REFERENCES visual_notes(id) ON DELETE CASCADE,
        folder_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        PRIMARY KEY(note_id, folder_id)
      );
      CREATE TABLE visual_links (
        note_id TEXT NOT NULL REFERENCES visual_notes(id) ON DELETE CASCADE,
        pin TEXT, dismissed INTEGER NOT NULL,
        occurrence INTEGER REFERENCES occurrences(id) ON DELETE CASCADE,
        line INTEGER REFERENCES captions(id) ON DELETE CASCADE,
        other TEXT REFERENCES visual_notes(id) ON DELETE CASCADE, other_pin TEXT,
        CHECK ((occurrence IS NOT NULL) + (line IS NOT NULL) + (other IS NOT NULL) = 1)
      );
      CREATE INDEX visual_links_note ON visual_links(note_id);
    `,
      `CREATE TABLE visual_scenes (
        photo_id TEXT PRIMARY KEY REFERENCES visual_images(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        scene TEXT NOT NULL CHECK(json_valid(scene)),
        pins TEXT NOT NULL CHECK(json_valid(pins))
      );`,
    ],
  });

  const rows = db.query<{ body: string }, []>(
    "SELECT json_remove(body, '$.folderIds', '$.cards') AS body FROM visual_notes ORDER BY created_at DESC",
  );
  // Resolve the sitting through the saved line: splitting or joining sessions can change it.
  const links = db.query<
    {
      note_id: string;
      pin: string | null;
      dismissed: number;
      other: string | null;
      other_pin: string;
      occurrence_id: number;
      session_id: number | null;
      source_id: string;
      confidential: number;
    },
    []
  >(`SELECT l.*, c.session_id, c.source_id, o.id AS occurrence_id, o.confidential
    FROM visual_links l LEFT JOIN captions c ON c.id=l.line
    LEFT JOIN sessions s ON s.id=c.session_id
    LEFT JOIN occurrences o ON o.id=COALESCE(s.occurrence_id,l.occurrence)
    WHERE o.deleted_at IS NULL ORDER BY l.rowid`);
  function list() {
    const notes = rows.all().map(({ body }): VisualNote => JSON.parse(body));
    const byId = new Map(notes.map((n) => [n.id, n]));
    const neighbours = new Map<string, Set<string>>();
    const restrict = (note: VisualNote) => {
      note.restricted = true;
      note.confidential = true;
    };
    for (const row of links.all()) {
      const note = byId.get(row.note_id)!;
      let target: NoteLink["target"];
      if (row.other) {
        const other = byId.get(row.other)!;
        if (!other.pins.some((p) => p.id === row.other_pin)) continue;
        target = { noteId: row.other, pinId: row.other_pin };
        if (!row.dismissed) {
          if (!neighbours.has(note.id)) neighbours.set(note.id, new Set());
          neighbours.get(note.id)!.add(other.id);
        }
      } else {
        target = {
          occurrenceId: row.occurrence_id,
          ...(row.session_id && { sessionId: row.session_id, captionId: row.source_id }),
        };
        if (row.confidential && !row.dismissed) restrict(note);
      }
      note.links.push({ pinId: row.pin, target, dismissed: !!row.dismissed });
    }
    // Any chain to a confidential source restricts automatic work, including cycles.
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, ids] of neighbours) {
        const note = byId.get(id)!;
        if (!note.restricted && [...ids].some((other) => byId.get(other)?.confidential)) {
          restrict(note);
          changed = true;
        }
      }
    }
    return notes;
  }
  const get = (id: string) => list().find((note) => note.id === id);
  const insertLink =
    db.prepare(`INSERT INTO visual_links(note_id,pin,dismissed,occurrence,line,other,other_pin)
    VALUES (?,?,?,?,?,?,?)`);
  const line = db.query<{ id: number }, [number, string, number]>(`SELECT c.id FROM captions c
    JOIN sessions s ON s.id=c.session_id WHERE c.session_id=? AND c.source_id=? AND s.occurrence_id=?`);
  const save = db.transaction((input: VisualNote, images: NoteImage[]) => {
    const { id, revision, links, ...rest } = input;
    const existing = get(id);
    if ((existing?.revision ?? 0) !== revision) return;
    const createdAt = existing?.createdAt ?? Date.now();
    const body = JSON.stringify({
      ...rest,
      id,
      revision: revision + 1,
      createdAt,
      links: [],
      restricted: false,
    });
    // Keep legacy Workshop edits on disk without exposing them in the note editor.
    db.query(
      `INSERT INTO visual_notes VALUES (?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, body=CASE
        WHEN json_array_length(visual_notes.body, '$.cards') > 0
        THEN json_set(excluded.body, '$.cards', json_extract(visual_notes.body, '$.cards'))
        ELSE excluded.body END`,
    ).run(id, revision + 1, createdAt, body);
    const keep = new Set(input.photos.map((photo) => photo.id));
    for (const photo of existing?.photos ?? [])
      if (!keep.has(photo.id)) db.query("DELETE FROM visual_images WHERE id=?").run(photo.id);
    for (const image of images)
      db.query("INSERT INTO visual_images VALUES (?,?,?,?)").run(
        image.id,
        id,
        Buffer.from(image.data, "base64"),
        Buffer.from(image.thumbnail, "base64"),
      );
    db.query("DELETE FROM visual_links WHERE note_id=?").run(id);
    db.query(
      `DELETE FROM visual_links WHERE other=? AND other_pin NOT IN
      (SELECT json_extract(value,'$.id') FROM json_each(?, '$.pins'))`,
    ).run(id, body);
    for (const { pinId, target, dismissed } of links) {
      const common = [id, pinId, Number(dismissed)];
      if ("noteId" in target) insertLink.run(...common, null, null, target.noteId, target.pinId);
      else if (target.sessionId) {
        const caption = line.get(target.sessionId, target.captionId!, target.occurrenceId);
        if (!caption) throw new Error("This transcript line is no longer available.");
        insertLink.run(...common, null, caption.id, null, null);
      } else insertLink.run(...common, target.occurrenceId, null, null, null);
    }
    return get(id);
  });
  return {
    async scene(photoId) {
      const row = db
        .query<{ revision: number | null; scene: string; pins: string }, [string]>(
          `SELECT s.revision,s.scene,s.pins FROM visual_images i
         LEFT JOIN visual_scenes s ON s.photo_id=i.id WHERE i.id=?`,
        )
        .get(photoId);
      if (!row) return undefined;
      return row.revision === null
        ? null
        : { revision: row.revision, scene: row.scene, pinIds: JSON.parse(row.pins) };
    },
    async saveScene(photoId, { revision, scene, pinIds }) {
      const pins = JSON.stringify(pinIds);
      const result =
        revision === 0
          ? db
              .query(
                `INSERT INTO visual_scenes(photo_id,revision,scene,pins)
            SELECT id,1,?,? FROM visual_images WHERE id=? ON CONFLICT(photo_id) DO NOTHING`,
              )
              .run(scene, pins, photoId)
          : db
              .query(
                `UPDATE visual_scenes SET scene=?,pins=?,revision=revision+1
            WHERE photo_id=? AND revision=?`,
              )
              .run(scene, pins, photoId, revision);
      return result.changes ? revision + 1 : undefined;
    },
    async list() {
      return list();
    },
    async get(id) {
      return get(id);
    },
    async save(note, images) {
      return save.immediate(note, images);
    },
    async image(id, thumbnail) {
      return db
        .query<{ bytes: Uint8Array }, [string]>(
          `SELECT ${thumbnail ? "thumbnail" : "image"} AS bytes FROM visual_images WHERE id=?`,
        )
        .get(id)?.bytes;
    },
    async remove(id) {
      db.query("DELETE FROM visual_notes WHERE id=?").run(id);
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    },
  };
}
