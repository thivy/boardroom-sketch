import { rmSync } from "node:fs";
import { expect, test } from "bun:test";
import type { BoardInput, GraphCommand } from "@app/contracts";
import {
  agentBoardSqlite,
  graphSqlite,
  housekeepingSqlite,
  openDatabase,
  transcriptsSqlite,
} from "@app/storage-sqlite/index";

const meeting = { id: "launch", title: "Launch" };

async function setup(db: ReturnType<typeof openDatabase>) {
  const board = agentBoardSqlite(db);
  const graph = graphSqlite(db);
  const transcripts = transcriptsSqlite(db);
  const session = await transcripts.startSession(meeting, 1000);
  const { occurrenceId, id: sessionId } = session;
  const { id: graphId } = await graph.ensureGraph(occurrenceId);
  const text = "Ship on Friday";
  await transcripts.saveCaption(sessionId, {
    id: "a",
    text,
    speakerId: "d",
    speaker: "Dana",
    at: 1010,
  });
  const input: BoardInput = {
    graphId,
    occurrenceId,
    sessionId,
    account: "test",
    role: "triage",
    card: "a",
    revision: "1",
    item: "date",
    title: "Launch date",
    evidence: [text],
    payload: "{}",
  };
  const command: GraphCommand = {
    kind: "create_node",
    input: {
      graphId,
      type: "decision",
      title: text,
      evidence: [{ sessionId, captionId: "a", quote: text }],
    },
  };
  return { board, graph, transcripts, input, command };
}

test("deduplication includes graph, session, card, revision, item and role", async () => {
  using db = openDatabase({ path: ":memory:" });
  const { board, graph, transcripts, input } = await setup(db);
  await transcripts.endSession(input.sessionId, 1100, "stopped");
  const next = await transcripts.startSession(meeting, 1200);
  const other = await graph.startVersion(input.occurrenceId);
  expect(
    board.enqueue([
      input,
      { ...input, title: "duplicate" },
      { ...input, graphId: other.id },
      { ...input, sessionId: next.id },
      { ...input, card: "b" },
      { ...input, revision: "2" },
      { ...input, item: "venue" },
      { ...input, role: "decision" },
    ]),
  ).toHaveLength(7);
  expect(board.list(input.graphId)).toHaveLength(6);
  expect(board.pending()[0].title).toBe(input.title);
});

test("reclaim fences stale attempts and only failed jobs can be manually retried", async () => {
  using db = openDatabase({ path: ":memory:" });
  const { board, input, command } = await setup(db);
  const [{ id }] = board.enqueue([input]);
  const stale = board.claim(id)!;
  expect(board.claim(id)).toBeUndefined();
  expect(board.pending()).toEqual([]);
  db.exec("UPDATE agent_assignments SET started = started - 300001");
  expect(board.pending()).toMatchObject([{ id, state: "queued" }]);
  const current = board.claim(id)!;
  board.fail(stale, "stale", false);
  board.supersede(stale);
  expect(board.complete(stale, { rejected: [] }, [command], () => [input])).toBeUndefined();
  expect(board.list(input.graphId)).toEqual([current]);
  board.fail(current, "temporary", true);
  expect(board.pending()).toMatchObject([{ error: "temporary", state: "queued" }]);
  board.fail(board.claim(id)!, "permanent", false);
  expect(board.pending()).toEqual([]);
  expect(board.retry(id)).toBe(true);
  expect(board.retry(id)).toBe(false);
  const last = board.claim(id)!;
  expect(last.attempts).toBe(4);
  board.supersede(last);
  expect(board.retry(id)).toBe(false);
  expect(board.list(input.graphId)[0].state).toBe("superseded");
});

test("child insertion failure rolls back the graph, log, completion and earlier children", async () => {
  using db = openDatabase({ path: ":memory:" });
  const { board, graph, input, command } = await setup(db);
  const job = board.claim(board.enqueue([input])[0].id)!;
  expect(() =>
    board.complete(job, { rejected: [] }, [command], () => [
      { ...input, role: "topic" },
      { ...input, graphId: -1 },
    ]),
  ).toThrow();
  expect(board.list(input.graphId)).toEqual([job]);
  expect((await graph.getGraph(input.graphId)).nodes).toEqual([]);
  expect((await graph.asOf(input.graphId, { at: Date.now() })).nodes).toEqual([]);
});

test("completion, rule errors and children survive reopening and cascade on purge", async () => {
  const path = `board-${crypto.randomUUID()}.db`;
  try {
    const { input, job } = await (async () => {
      using db = openDatabase({ path });
      const { board, input, command } = await setup(db);
      const job = board.claim(board.enqueue([input])[0].id)!;
      const results = board.complete(
        job,
        { rejected: ["bad quote"], result: "done", model: "test-model" },
        [command, { kind: "delete_node", input: { nodeId: "missing" } }],
        ([first]) =>
          first.ok ? [{ ...input, role: "topic", parent: job.id, item: first.nodeId! }] : [],
      );
      expect(results).toMatchObject([{ ok: true }, { ok: false }]);
      return { input, job };
    })();
    using db = openDatabase({ path });
    const board = agentBoardSqlite(db);
    const [saved, child] = board.list(input.graphId);
    expect(saved).toMatchObject({
      ...input,
      state: "completed",
      accepted: 1,
      result: "done",
      model: "test-model",
    });
    expect(saved.rejected).toEqual(["bad quote", expect.any(String)]);
    expect(board.enqueue([input])).toEqual([]);
    expect(board.pending()).toEqual([child]);
    const graph = await graphSqlite(db).getGraph(input.graphId);
    expect(child).toMatchObject({ parent: job.id, item: graph.nodes[0].id });
    const house = housekeepingSqlite(db);
    await house.deleteOccurrence(input.occurrenceId);
    await house.purgeDeleted(Date.now() + 1);
    expect(board.list(input.graphId)).toEqual([]);
  } finally {
    rmSync(path, { force: true });
  }
});
