import { expect, test } from "bun:test";
import { noteSessions, type VisualNote } from "@app/contracts";
import {
  openDatabase,
  visualNotesSqlite,
  transcriptsSqlite,
  housekeepingSqlite,
} from "@app/storage-sqlite/index";

test("visual notes retain sources across splits and lose only references when evidence goes", async () => {
  const db = openDatabase({ path: ":memory:" });
  try {
    const meetings = transcriptsSqlite(db);
    const notes = visualNotesSqlite(db);
    const housekeeping = housekeepingSqlite(db);
    const meeting = { id: "test", title: "Launch review" };
    const first = await meetings.startSession(meeting, 1000);
    await meetings.endSession(first.id, 2000, "ended");
    const second = await meetings.startSession(meeting, 3000);
    await meetings.saveCaption(second.id, {
      id: "a",
      at: 3100,
      text: "Try checkout",
      speaker: "Demo",
      speakerId: "d",
    });
    await meetings.endSession(second.id, 4000, "ended");
    const capture: VisualNote = {
      id: "board",
      revision: 0,
      createdAt: 0,
      title: "Checkout",
      date: "2026-12-24",
      category: "Sketch",
      tags: [],
      photos: [{ id: "photo", caption: "Wall", width: 640, height: 480, warnings: [] }],
      pins: [],
      insights: [],
      retired: [],
      confidential: false,
      links: [
        {
          pinId: null,
          dismissed: false,
          target: { occurrenceId: second.occurrenceId, sessionId: second.id, captionId: "a" },
        },
      ],
    };
    const saved = await notes.save(capture, [{ id: "photo", data: "AQID", thumbnail: "BA==" }]);
    expect(saved?.revision).toBe(1);
    const drawing = {
      revision: 0,
      pinIds: ["sticky"],
      scene: JSON.stringify({
        type: "excalidraw",
        elements: [
          {
            type: "freedraw",
            points: [
              [0, 0],
              [3, 5],
            ],
          },
        ],
      }),
    };
    expect(await notes.scene("photo")).toBeNull();
    expect(await notes.saveScene("photo", drawing)).toBe(1);
    expect(await notes.saveScene("photo", drawing)).toBeUndefined();
    expect(await visualNotesSqlite(db).scene("photo")).toEqual({ ...drawing, revision: 1 });
    const cleared = {
      ...drawing,
      revision: 1,
      scene: JSON.stringify({ type: "excalidraw", elements: [] }),
    };
    expect(await notes.saveScene("photo", cleared)).toBe(2);
    expect(await notes.saveScene("photo", { ...drawing, revision: 1 })).toBeUndefined();
    expect(await notes.scene("photo")).toEqual({ ...cleared, revision: 2 });
    expect((await notes.get("board"))?.revision).toBe(1);
    expect(await notes.save(capture, [])).toBeUndefined();
    db.exec(
      `UPDATE visual_notes SET body=json_set(body, '$.cards', json('[{"text":"Old draft"}]'))`,
    );
    const legacy = await notes.get("board");
    expect(legacy).not.toHaveProperty("cards");
    await notes.save({ ...legacy!, title: "Updated checkout" }, []);
    expect(
      db.query("SELECT json_extract(body, '$.cards[0].text') AS draft FROM visual_notes").get(),
    ).toEqual({ draft: "Old draft" });
    const split = await housekeeping.split(second.id);
    db.prepare("UPDATE occurrences SET confidential = 1 WHERE id = ?").run(split);
    const reopened = await visualNotesSqlite(db).get("board");
    expect(reopened?.links[0].target).toEqual({
      occurrenceId: split,
      sessionId: second.id,
      captionId: "a",
    });
    expect(reopened?.confidential).toBe(true);
    expect(Array.from((await notes.image("photo", false)) ?? [])).toEqual([1, 2, 3]);
    await housekeeping.deleteOccurrence(split);
    await housekeeping.purgeDeleted(Date.now() + 1);
    expect((await notes.get("board"))?.links).toEqual([]);
    // A board whose only home was a legacy folder must be available for session recovery.
    db.exec(`INSERT INTO workspaces VALUES (1, 'Workshop', 1, 1);
      INSERT INTO visual_folders VALUES ('board', 1);
      UPDATE visual_notes SET body=json_set(body,'$.folderIds',json('[]')) WHERE id='board'`);
    const [unfiled] = await visualNotesSqlite(db).list();
    expect(noteSessions(unfiled).size).toBe(0);
    expect(unfiled).not.toHaveProperty("folderIds");
    const attached = await notes.save(
      {
        ...unfiled,
        links: [{ pinId: null, dismissed: false, target: { occurrenceId: first.occurrenceId } }],
      },
      [],
    );
    expect(attached?.links[0].target).toEqual({ occurrenceId: first.occurrenceId });
    expect(Array.from((await notes.image("photo", false)) ?? [])).toEqual([1, 2, 3]);
    await notes.remove("board");
    expect(await notes.scene("photo")).toBeUndefined();
    expect(await notes.saveScene("photo", drawing)).toBeUndefined();
    expect(await notes.image("photo", true)).toBeUndefined();
    expect(await notes.image("photo", false)).toBeUndefined();
    expect(await notes.list()).toEqual([]);
  } finally {
    db.close();
  }
});
