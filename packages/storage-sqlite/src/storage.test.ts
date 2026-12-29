import { afterEach, describe, expect, test } from "bun:test";
import { chatKey, type Caption } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { chatsSqlite } from "@app/storage-sqlite/chats";
import { migrate, openDatabase } from "@app/storage-sqlite/database";
import { graphSqlite } from "@app/storage-sqlite/graph";
import { graphMigration } from "@app/storage-sqlite/graph-schema";
import { housekeepingSqlite } from "@app/storage-sqlite/housekeeping";
import { librarySqlite } from "@app/storage-sqlite/library";
import { pipelineLogSqlite } from "@app/storage-sqlite/pipeline-log";
import { pocsSqlite } from "@app/storage-sqlite/pocs";
import { seriesSqlite } from "@app/storage-sqlite/series";
import { transcriptsSqlite } from "@app/storage-sqlite/transcripts";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

const HOUR = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 10, 3, 9);
const MEETING = { id: "19:meeting_weekly", title: "Launch weekly" };

const open: Database[] = [];
afterEach(() => {
  for (const db of open.splice(0)) db.close();
});

function setUp() {
  const db = openDatabase({ path: ":memory:" });
  open.push(db);
  const transcripts = transcriptsSqlite(db);
  return {
    db,
    transcripts,
    graph: graphSqlite(db),
    log: pipelineLogSqlite(db),
    chats: chatsSqlite(db),
    pocs: pocsSqlite(db),
    series: seriesSqlite(db),
    house: housekeepingSqlite(db),
  };
}

const line = (id: string, text: string, at = T0, speaker = "Dana"): Caption => ({
  id,
  speaker,
  speakerId: `8:orgid:${speaker.toLowerCase()}`,
  text,
  at,
});

/** One finished recording, with the lines given. */
async function record(
  { transcripts }: ReturnType<typeof setUp>,
  at: number,
  lines: Caption[],
  minutes = 30,
) {
  const session = await transcripts.startSession(MEETING, at);
  for (const caption of lines) await transcripts.saveCaption(session.id, { ...caption, at });
  await transcripts.endSession(session.id, at + minutes * 60_000, "stopped");
  return session;
}

describe("workspace library", () => {
  test("a long transcript appears at import time without moving its captions or skipping older cards", async () => {
    const { db, transcripts } = setUp();
    const library = librarySqlite(db, transcripts);
    const now = Date.now();
    const older = await transcripts.createEmpty(now - 30 * 60_000);
    const id = await transcripts.importTranscript("Planning", [
      { speaker: "Dana", text: "Start", start: 0, end: 1000 },
      { speaker: "Raj", text: "Finish", start: HOUR - 1000, end: HOUR },
    ]);
    const first = await library.pages({ list: false });
    expect(first.pages[0].occurrence.id).toBe(id);
    expect((await library.index("recent"))[0].occurrence.id).toBe(id);
    const saved = (await transcripts.getOccurrence(id))!;
    expect(first.pages[0].occurrence.listedAt).toBe(saved.occurrence.endedAt!);
    expect(first.pages[0].occurrence.startedAt).toBe(saved.occurrence.startedAt);
    expect(first.pages[0].durationMs).toBe(HOUR);
    expect(saved.captions[0].startedAt).toBe(saved.occurrence.endedAt! - HOUR);

    // Put the import on the page boundary: its transcript starts before the next card.
    for (let i = 1; i < 12; i++) await transcripts.createEmpty(saved.occurrence.endedAt! + i);
    const page = await library.pages({ list: true });
    expect(page.next?.id).toBe(id);
    const next = await library.pages({ list: true, before: page.next! });
    expect(next.pages.map((p) => p.occurrence.id)).toEqual([older.id]);
  });

  test.each(["meeting", "thought"] as const)(
    "a blank item becomes a %s without losing its name or identity",
    async (kind) => {
      const { db, transcripts } = setUp();
      const library = librarySqlite(db, transcripts);
      const item = await transcripts.createEmpty(T0);
      expect(item).toMatchObject({ kind: "empty", sessions: [], endedAt: T0 });
      await transcripts.updateOccurrence(item.id, { title: "Planning" });
      expect((await library.pages({ list: true })).pages[0].occurrence).toMatchObject({
        kind: "empty",
        title: "Planning",
      });
      expect((await library.pages({ list: true, kind: "meeting" })).total).toBe(0);
      const source = kind === "meeting" ? MEETING : { id: "thought:1", title: "Thinking aloud" };
      const session = await transcripts.startSession(source, T0 + 24 * HOUR, kind, item.id);
      expect(session.occurrenceId).toBe(item.id);
      await transcripts.saveCaption(session.id, line("1", "New line", session.startedAt));
      await transcripts.endSession(session.id, session.startedAt + 1000, "stopped");
      expect((await transcripts.getOccurrence(item.id))?.occurrence).toMatchObject({
        title: "Planning",
        kind,
        meetingId: source.id,
        captionCount: 1,
        startedAt: session.startedAt,
      });
      await expect(
        transcripts.startSession(MEETING, T0 + 25 * HOUR, "meeting", item.id),
      ).rejects.toThrow("no longer empty");
      expect((await library.pages({ list: false, kind })).total).toBe(1);
    },
  );

  test("explicit attachment bypasses automatic grouping and cannot revive a deleted item", async () => {
    const app = setUp();
    const first = await record(app, T0, []);
    const empty = await app.transcripts.createEmpty(T0 + HOUR);
    await app.house.deleteOccurrence(empty.id);
    await expect(
      app.transcripts.startSession(MEETING, T0 + HOUR, "meeting", empty.id),
    ).rejects.toThrow("no longer empty");
    await app.house.restoreOccurrence(empty.id);
    const second = await app.transcripts.startSession(MEETING, T0 + HOUR, "meeting", empty.id);
    expect(second.occurrenceId).toBe(empty.id);
    expect(second.occurrenceId).not.toBe(first.occurrenceId);
  });

  test("pages tied timestamps without duplicates and keeps live sessions above filtered results", async () => {
    const app = setUp();
    const library = librarySqlite(app.db, app.transcripts);
    const ids = [];
    for (let i = 0; i < 17; i++) {
      const session = await app.transcripts.startSession(
        { id: `m${i}`, title: `Meeting ${i}` },
        T0,
      );
      await app.transcripts.endSession(session.id, T0 + HOUR, "ended");
      ids.unshift(session.occurrenceId);
    }
    const live = await app.transcripts.startSession(
      { id: "thought:live", title: "Thinking" },
      T0,
      "thought",
    );
    const first = await library.pages({ list: false, kind: "meeting" });
    expect(first.total).toBe(ids.length);
    expect(first.pages[0].occurrence.id).toBe(live.occurrenceId);
    expect(first.next).not.toBeNull();
    await app.house.deleteOccurrence(first.next!.id);
    const next = await library.pages({ list: false, kind: "meeting", before: first.next! });
    expect([...first.pages.slice(1), ...next.pages].map((p) => p.occurrence.id)).toEqual(ids);
    expect(next.next).toBeNull();
    expect((await library.pages({ list: true, kind: "thought" })).total).toBe(0);
    expect(
      (await library.index("recent")).filter((p) => p.occurrence.endedAt !== null),
    ).toHaveLength(6);
  });

  test("only grid cards that show drawings include evidence; connections keep every decision", async () => {
    const app = setUp();
    const library = librarySqlite(app.db, app.transcripts);
    const session = await record(app, T0, [line("a", "Choose checkout")]);
    await record(app, T0 + HOUR, [line("b", "Follow up")]);
    const { id: graphId } = await app.graph.ensureGraph(session.occurrenceId);
    await app.graph.setSummary(graphId, { text: "Checkout review", at: T0 });
    for (let i = 0; i < 3; i++) {
      await app.graph.createNode({
        graphId,
        type: "decision",
        status: "decided",
        title: `Choice ${i}`,
        evidence: [{ sessionId: session.id, captionId: "a", quote: "Choose checkout" }],
      });
      if (!i)
        expect((await library.pages({ list: false })).pages[0]).toMatchObject({
          summary: "Checkout review",
          strokes: [],
        });
    }
    const card = (await library.pages({ list: false })).pages[0];
    expect(card.strokes).toHaveLength(3);
    expect(card.durationMs).toBe(HOUR);
    expect(card.occurrence).not.toHaveProperty("sessions");
    expect(card.occurrence).not.toHaveProperty("speakers");
    expect((await library.pages({ list: true })).pages[0]).toMatchObject({
      summary: null,
      strokes: [],
      decisions: [],
      captionCount: 2,
    });
    expect((await library.index("connections"))[0].decisions).toEqual([
      "Choice 0",
      "Choice 1",
      "Choice 2",
    ]);
    expect((await library.index("recent"))[0].decisions).toEqual([]);
  });
});

describe("occurrences", () => {
  test("a restart in one sitting stays in one occurrence; next week starts another", async () => {
    const app = setUp();
    const first = await record(app, T0, [line("a", "one")]);
    const restarted = await record(app, T0 + HOUR, [line("b", "two")]);
    const nextWeek = await record(app, T0 + 7 * 24 * HOUR, [line("c", "three")]);
    expect(restarted.occurrenceId).toBe(first.occurrenceId);
    expect(nextWeek.occurrenceId).not.toBe(first.occurrenceId);

    const saved = await app.transcripts.getOccurrence(first.occurrenceId);
    expect(saved?.captions.map((caption) => caption.text)).toEqual(["one", "two"]);
  });

  test("databases from before occurrences keep their graph, on the sitting it quotes", async () => {
    const db = openDatabase({ path: ":memory:" });
    open.push(db);
    migrate(db, { ...transcriptsMigration, steps: transcriptsMigration.steps.slice(0, 1) });
    migrate(db, { ...graphMigration, steps: graphMigration.steps.slice(0, 1) });
    const week = 7 * 24 * HOUR;
    db.exec(`
      INSERT INTO meetings VALUES ('m', 'Weekly', ${T0}, ${T0});
      INSERT INTO speakers VALUES ('dana', 'Dana', ${T0});
      INSERT INTO sessions (id, meeting_id, started_at, ended_at) VALUES
        (1, 'm', ${T0}, ${T0 + HOUR}), (2, 'm', ${T0 + 2 * HOUR}, ${T0 + 3 * HOUR}),
        (3, 'm', ${T0 + week}, ${T0 + week + HOUR});
      INSERT INTO captions (id, session_id, source_id, speaker_id, text, started_at, updated_at) VALUES
        (1, 2, 'x', 'dana', 'we ship on the ninth', ${T0}, ${T0});
      INSERT INTO graph_nodes (id, meeting_id, type, status, title, origin, created_at, updated_at)
        VALUES ('n', 'm', 'decision', 'decided', 'Ship on the ninth', 'stated', ${T0}, ${T0});
      INSERT INTO graph_ops (id, meeting_id, kind, source, node_id, detail, created_at)
        VALUES (1, 'm', 'create_node', 'stated', 'n', '{}', ${T0});
      INSERT INTO graph_evidence VALUES (1, 1, 1, 'we ship on the ninth');`);

    const transcripts = transcriptsSqlite(db);
    const graph = graphSqlite(db);
    const occurrences = await transcripts.listOccurrences();
    expect(occurrences.map((item) => item.sessions.map((session) => session.id))).toEqual([
      [3],
      [1, 2],
    ]);
    expect(await graph.listGraphs(occurrences[0].id)).toEqual([]);
    const [version] = await graph.listGraphs(occurrences[1].id);
    expect(version).toMatchObject({ state: "current", nodes: 1 });
    expect(await graph.quotes(version.id)).toMatchObject([{ nodeId: "n", captionId: "x" }]);
  });

  test("splitting and joining moves recordings, and never leaves two current graphs", async () => {
    const app = setUp();
    const first = await record(app, T0, [line("a", "one")]);
    const second = await record(app, T0 + HOUR, [line("b", "two")]);
    const later = await app.house.split(second.id);
    expect(later).not.toBe(first.occurrenceId);
    await app.graph.ensureGraph(first.occurrenceId);
    await app.graph.ensureGraph(later);

    expect(await app.house.join(later)).toBe(first.occurrenceId);
    expect(await app.transcripts.getOccurrence(later)).toBeUndefined();
    const joined = await app.transcripts.getOccurrence(first.occurrenceId);
    expect(joined?.captions).toHaveLength(2);
    const states = (await app.graph.listGraphs(first.occurrenceId)).map((item) => item.state);
    expect(states.sort()).toEqual(["archived", "current"]);
  });
});

describe("graph versions", () => {
  async function withGraph() {
    const app = setUp();
    const session = await record(app, T0, [
      line("a", "so decision we ship on the ninth"),
      line("b", "maybe a dark theme one day", T0, "Raj"),
      line("c", "somebody has to write the notes", T0, "Raj"),
    ]);
    const { id: graphId } = await app.graph.ensureGraph(session.occurrenceId);
    const from = (captionId: string, quote: string) => [
      { sessionId: session.id, captionId, quote },
    ];
    const topic = await app.graph.createNode({
      graphId,
      type: "topic",
      title: "Launch date",
      evidence: from("a", "we ship"),
    });
    const decision = await app.graph.createNode({
      graphId,
      type: "decision",
      status: "decided",
      title: "Ship on the ninth",
      topicId: topic.id,
      evidence: from("a", "we ship on the ninth"),
    });
    const idea = await app.graph.createNode({
      graphId,
      type: "proposal",
      title: "Dark theme",
      evidence: from("b", "a dark theme"),
    });
    const action = await app.graph.createNode({
      graphId,
      type: "action",
      title: "Write the notes",
      evidence: from("c", "write the notes"),
    });
    return { app, session, graphId, topic, decision, idea, action, from };
  }

  test("a rebuild keeps what a person confirmed or removed, and nothing else", async () => {
    const { app, session, decision, idea, action } = await withGraph();
    await app.graph.apply([{ kind: "confirm_node", input: { nodeId: decision.id } }]);
    await app.graph.deleteNode({ nodeId: idea.id, source: "human", rationale: "Not said" });

    const next = await app.graph.startVersion(session.occurrenceId);
    const graph = await app.graph.getGraph(next.id);
    expect(graph.nodes.map((node) => node.title).sort()).toEqual([
      "Launch date",
      "Ship on the ninth",
    ]);
    const kept = graph.nodes.find((node) => node.type === "decision")!;
    expect(kept).toMatchObject({ origin: "human", rootId: decision.rootId, status: "decided" });
    expect(kept.topicId).toBe(graph.nodes.find((node) => node.type === "topic")!.id);
    expect(await app.graph.removedByPeople(next.id)).toEqual([
      { type: "proposal", title: "Dark theme", lines: [`${session.id}:b`] },
    ]);

    // The old version stays in use until the new one is ready, and can be gone back to.
    const states = async () =>
      (await app.graph.listGraphs(session.occurrenceId)).map((item) => item.state);
    expect(await states()).toEqual(["building", "current"]);
    await app.graph.makeCurrent(next.id);
    expect(await states()).toEqual(["current", "archived"]);
    expect(await app.graph.getNode(action.id)).toBeDefined();
  });

  test("ideas behind a prototype are kept too", async () => {
    const { app, session, idea } = await withGraph();
    const next = await app.graph.startVersion(session.occurrenceId, { keepRoots: [idea.rootId] });
    expect((await app.graph.getGraph(next.id)).nodes).toMatchObject([
      { title: "Dark theme", origin: "stated", rootId: idea.rootId },
    ]);
  });

  test("the log rebuilds a graph that people have edited and undone", async () => {
    const { app, graphId, topic, decision } = await withGraph();
    const [removed] = await app.graph.apply(
      [{ kind: "delete_node", input: { nodeId: topic.id, rationale: "Too broad" } }],
      { source: "human" },
    );
    expect((await app.graph.getNode(decision.id))?.topicId).toBeNull();
    const [undone] = await app.graph.apply([
      { kind: "undo", input: { opId: removed.ok ? removed.opId : 0 } },
    ]);
    expect(undone.ok).toBe(true);
    expect((await app.graph.getNode(decision.id))?.topicId).toBe(topic.id);

    const byId = (nodes: { id: string }[]) => nodes.toSorted((a, b) => a.id.localeCompare(b.id));
    const live = await app.graph.getGraph(graphId);
    const replayed = await app.graph.asOf(graphId, { at: Date.now() });
    expect(byId(replayed.nodes)).toEqual(byId(live.nodes));
  });

  test("undoing one change leaves later ones alone, and gives the item back its origin", async () => {
    const { app, idea } = await withGraph();
    const [renamed] = await app.graph.apply(
      [{ kind: "update_node", input: { nodeId: idea.id, title: "Night theme", rationale: "x" } }],
      { source: "human" },
    );
    await app.graph.setStatus({
      nodeId: idea.id,
      status: "adopted",
      source: "human",
      rationale: "Agreed",
    });
    await app.graph.apply([{ kind: "undo", input: { opId: renamed.ok ? renamed.opId : 0 } }]);
    expect(await app.graph.getNode(idea.id)).toMatchObject({
      title: "Dark theme",
      status: "adopted",
      origin: "stated",
    });
  });

  test("a model cannot overwrite what a person inked, and a person can make any move", async () => {
    const { app, decision, action } = await withGraph();
    await app.graph.apply([{ kind: "confirm_node", input: { nodeId: decision.id } }]);
    const [refused] = await app.graph.apply([
      { kind: "set_status", input: { nodeId: decision.id, status: "reversed", rationale: "x" } },
    ]);
    expect(refused).toMatchObject({ ok: false, code: "outranked" });

    const dropped = { nodeId: action.id, source: "human", rationale: "x" } as const;
    await app.graph.setStatus({ ...dropped, status: "dropped" });
    expect(await app.graph.setStatus({ ...dropped, status: "intent" })).toMatchObject({
      status: "intent",
    });
  });
});

describe("purging a meeting", () => {
  test("takes everything built from it, and leaves no trace of the words in the file", async () => {
    const app = setUp();
    const secret = "the merger with Contoso is on";
    const session = await record(app, T0, [
      line("a", secret),
      line("b", "we ship on the ninth of March"),
    ]);
    const { occurrenceId } = session;
    const { id: graphId } = await app.graph.ensureGraph(occurrenceId);
    const evidence = (captionId: string, quote: string) => [
      { sessionId: session.id, captionId, quote },
    ];
    const merger = await app.graph.createNode({
      graphId,
      type: "claim",
      title: "Merger with Contoso",
      evidence: evidence("a", secret),
    });
    const ship = await app.graph.createNode({
      graphId,
      type: "decision",
      title: "Ship on the ninth",
      evidence: evidence("b", "we ship on the ninth"),
    });
    await app.graph.addEvidence({
      nodeId: ship.id,
      evidence: evidence("a", secret),
      rationale: "Because of the merger with Contoso",
    });
    await app.log.record(occurrenceId, "rejection", { change: secret });
    await app.chats.add(occurrenceId, "github.com/dana", { role: "user", text: secret, at: T0 });
    await app.graph.setSummary(graphId, { text: secret, at: T0 });
    const poc = await app.pocs.create({
      occurrenceId,
      title: "Contoso merger board",
      why: secret,
      origin: "asked",
      ideas: [merger.rootId],
    });

    await app.house.deleteOccurrence(occurrenceId);
    await app.house.purgeDeleted(Date.now() + 1);

    expect(await app.graph.getNode(merger.id)).toBeUndefined();
    expect(await app.graph.getNode(ship.id)).toBeUndefined();
    expect(await app.graph.quotes(graphId)).toHaveLength(0);
    expect(await app.pocs.get(poc.id)).toBeUndefined();
    expect(Buffer.from(app.db.serialize()).includes("Contoso")).toBe(false);
  });
});

test("a deleted meeting can be brought back until it is purged", async () => {
  const app = setUp();
  const { occurrenceId } = await record(app, T0, [line("a", "one")]);
  await app.house.deleteOccurrence(occurrenceId);
  expect(await app.transcripts.listOccurrences()).toEqual([]);
  await app.house.restoreOccurrence(occurrenceId);
  expect(await app.transcripts.listOccurrences()).toHaveLength(1);

  await app.house.deleteOccurrence(occurrenceId);
  expect(await app.house.purgeDeleted(Date.now() + 1)).toBe(1);
  await app.house.restoreOccurrence(occurrenceId);
  expect(await app.transcripts.listOccurrences()).toEqual([]);
});

test("an echo shows what a topic led to last time, until somebody says it is unrelated", async () => {
  const app = setUp();
  const topicIn = async (at: number, title: string, decision?: string) => {
    const session = await record(app, at, [line("a", `about ${title} we decided`)]);
    const { id: graphId } = await app.graph.ensureGraph(session.occurrenceId);
    const evidence = [{ sessionId: session.id, captionId: "a", quote: `about ${title}` }];
    const topic = await app.graph.createNode({ graphId, type: "topic", title, evidence });
    if (decision) {
      await app.graph.createNode({
        graphId,
        type: "decision",
        status: "decided",
        title: decision,
        topicId: topic.id,
        evidence,
      });
    }
    return { topic, occurrenceId: session.occurrenceId };
  };
  const before = await topicIn(T0, "Budget", "Cap the budget at 40k");
  const now = await topicIn(T0 + 7 * 24 * HOUR, "Money");
  await app.series.linkTopics(MEETING.id, now.topic.rootId, before.topic.rootId);
  expect(await app.series.echoes(now.occurrenceId)).toMatchObject([
    { topicRoot: now.topic.rootId, past: { title: "Cap the budget at 40k" } },
  ]);
  expect(await app.series.echoes(before.occurrenceId)).toEqual([]);

  await app.series.rejectLink(MEETING.id, before.topic.rootId, now.topic.rootId);
  await app.series.linkTopics(MEETING.id, before.topic.rootId, now.topic.rootId);
  expect(await app.series.echoes(now.occurrenceId)).toEqual([]);
});

test("work and personal accounts never share a chat", () => {
  expect(chatKey(1, "github.com/dana")).not.toBe(chatKey(1, "github.com/dana-work"));
});
