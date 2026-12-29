import { afterEach, expect, spyOn, test } from "bun:test";
import { fakeCopilot, restoreCopilot, type FakeRequest } from "@app/agents/testing";
import { createCaptionHandlers } from "@app/features/captions/server";
import type { ActiveRecording, BoardSnapshot, Turn } from "@app/contracts";
import {
  createAgentBoard,
  createGraphBuilder,
  createGraphPipeline,
} from "@app/features/graph/server";
import {
  agentBoardSqlite,
  graphSqlite,
  housekeepingSqlite,
  settingsSqlite,
  openDatabase,
  pipelineLogSqlite,
  transcriptsSqlite,
} from "@app/storage-sqlite";

afterEach(restoreCopilot);
const quote = "We need private networking";
const evidence = [{ line: "c1", quote }];
const theme = {
  changes: [
    { op: "add_node", ref: "$topic", nodeType: "topic", title: "Network access", evidence },
  ],
};
const triage = { route: "batch", expects: [], touches: [], wakeConnect: false };
async function until(check: () => boolean) {
  for (let n = 0; n < 300; n++) {
    if (check()) return;
    await Bun.sleep(5);
  }
  throw new Error("Board did not settle");
}

async function fixture(
  reply: (req: FakeRequest) => unknown,
  concurrency?: number,
  kind: ActiveRecording["kind"] = "thought",
) {
  const db = openDatabase({ path: ":memory:" });
  const transcripts = transcriptsSqlite(db);
  const graph = graphSqlite(db);
  const log = pipelineLogSqlite(db);
  const store = agentBoardSqlite(db);
  const session = await transcripts.startSession(
    { id: "synthetic", title: "Network planning" },
    Date.now(),
    kind,
  );
  const { occurrenceId } = session;
  const { id: graphId } = await graph.ensureGraph(occurrenceId);
  const { agents, enableDecisions, decisions } = fakeCopilot(reply);
  const settings = { enabled: true, login: "synthetic" };
  const shared = {
    graph,
    log,
    transcripts,
    openAgents: async () => agents,
    enabled: () => settings.enabled,
  };
  const board = createAgentBoard({
    concurrency,
    ...shared,
    board: store,
    active: { require: async () => ({ host: "example.invalid", login: settings.login }) },
    agentsFor: () => agents,
    changed: () => {},
  });
  const scope = { graphId, occurrenceId, account: await board.account(), sessionId: session.id };
  const entries = () => store.list(graphId);
  const api = (id?: number, activity = false) =>
    board.handle(
      new Request(
        `http://localhost/api/agent-board?occurrence=${occurrenceId}${activity ? "&view=activity" : ""}`,
        id
          ? {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ id }),
            }
          : {},
      ),
      () => undefined,
    );
  const turn = async (index: number, text = quote): Promise<Turn> => {
    const caption = {
      speaker: "Dana",
      speakerId: "d",
      id: String(index),
      text,
      at: Date.now(),
    };
    await transcripts.saveCaption(session.id, caption);
    return {
      speaker: "Dana",
      speakerId: "d",
      id: `${session.id}:${index}`,
      sessionId: session.id,
      startedAt: caption.at,
      endedAt: caption.at,
      lines: [caption],
    };
  };
  return {
    db,
    shared,
    turn,
    api,
    entries,
    enableDecisions,
    decisions,
    settings,
    scope,
    board,
    session,
    close: () => {
      board.stop();
      db.close();
    },
  };
}

test("a solo Teams turn reaches Extract at the first new line after 15 seconds, before stop", async () => {
  const f = await fixture(
    ({ instructions }) => {
      if (instructions.startsWith("You triage")) return triage;
      if (instructions.startsWith("A meeting has ended")) return { changes: [], summary: "" };
      return theme;
    },
    undefined,
    "meeting",
  );
  const { scope, session, shared, board, entries } = f;
  const recording: ActiveRecording = {
    meetingId: session.meetingId,
    title: "Network planning",
    kind: "meeting",
    session,
    state: "recording",
    unsaved: 0,
  };
  const pipeline = createGraphPipeline({ ...shared, board });
  const status = () => pipeline.status(scope.occurrenceId);
  const clock = spyOn(Date, "now");
  const say = async (offset: number, id: string, text: string) => {
    const at = session.startedAt + offset;
    clock.mockReturnValue(at);
    const caption = { id, speaker: "Dana", speakerId: "d", text, at };
    await shared.transcripts.saveCaption(session.id, caption);
    pipeline.observer.caption(recording, caption);
  };
  try {
    pipeline.observer.started?.(recording);
    await say(0, "1", quote);
    await say(14_999, "2", "We will test");
    await say(15_000, "2", "We will test this on Friday");
    expect(status()).toMatchObject({ collecting: true, waiting: 0 });
    expect(entries()).toHaveLength(0);
    await say(15_000, "3", "The next part");
    await until(() => status()?.read.length === 2);
    expect(entries().map((job) => job.role)).toEqual(["triage", "extract"]);
    expect(entries()[1].accepted).toBe(1);
    expect(entries()[1].evidence).toEqual([`Dana: ${quote}`, "Dana: We will test this on Friday"]);
    expect(status()).toMatchObject({ collecting: true, state: "following" });
  } finally {
    clock.mockRestore();
    pipeline.observer.ended(recording);
    await until(() => !status());
    f.close();
  }
});

test("live thought -> concurrent subscribers -> board -> isolated retry -> checked graph", async () => {
  const release = Promise.withResolvers<void>();
  let fail = true;
  let wrapped = false;
  const f = await fixture(async ({ instructions, prompt }) => {
    if (instructions.startsWith("You triage")) return { ...triage, expects: ["decision", "risk"] };
    if (instructions.startsWith("A meeting has ended")) {
      wrapped = true;
      return { changes: [], summary: "Network planning" };
    }
    if (prompt.startsWith("Assignment: extract only topic")) return theme;
    await release.promise;
    if (prompt.startsWith("Assignment: extract only risk")) {
      if (fail) throw new Error("Synthetic failure");
      return {
        changes: [
          {
            op: "add_node",
            ref: "$r",
            title: "Private networking",
            nodeType: "constraint",
            evidence,
          },
          {
            op: "add_node",
            ref: "$x",
            title: "Unsupported",
            nodeType: "risk",
            evidence: [{ line: "c1", quote: "not said here" }],
          },
        ],
      };
    }
    return { changes: [] };
  });
  const { scope, session, shared, board, entries } = f;
  const recording: ActiveRecording = {
    meetingId: session.meetingId,
    title: "Network planning",
    kind: "thought",
    session,
    state: "recording",
    unsaved: 0,
  };
  const pipeline = createGraphPipeline({ ...shared, board });
  pipeline.observer.started?.(recording);
  await f.turn(1);
  pipeline.observer.caption(recording, {
    id: "1",
    speaker: "Dana",
    speakerId: "d",
    text: quote,
    at: Date.now(),
  });
  pipeline.observer.ended(recording);
  await until(() => entries().filter((j) => j.state === "running").length === 2);
  expect(pipeline.status(scope.occurrenceId)?.collecting).toBe(false);
  const snapshot: BoardSnapshot = await (await f.api()).json();
  const activity = await (await f.api(undefined, true)).json();
  expect(activity).toMatchObject({ active: { decision: 1, risk: 1 }, pending: true });
  expect(activity).not.toHaveProperty("entries");
  expect(
    snapshot.entries
      .filter((j) => j.state === "running")
      .map((j) => j.role)
      .sort(),
  ).toEqual(["decision", "risk"]);
  expect(snapshot.entries.filter((j) => j.state === "queued")).toHaveLength(0);
  expect(
    new Set(snapshot.entries.filter((j) => j.state === "running").map((j) => j.card)).size,
  ).toBe(1);
  expect(snapshot.entries[0]).not.toHaveProperty("payload");
  expect(snapshot.entries[0]).not.toHaveProperty("account");
  expect(wrapped).toBe(false);
  release.resolve();
  await until(() => !pipeline.status(scope.occurrenceId));
  expect(wrapped).toBe(true);
  const risk = entries().find((j) => j.role === "risk")!;
  expect(risk).toMatchObject({ state: "failed", attempts: 2, error: "Synthetic failure" });
  f.settings.enabled = false;
  expect((await f.api(risk.id)).status).toBe(409);
  f.settings.enabled = true;
  f.settings.login = "different";
  expect((await f.api(risk.id)).status).toBe(409);
  f.settings.login = "synthetic";
  fail = false;
  expect((await f.api(risk.id)).status).toBe(202);
  await board.wait(scope);
  expect(entries().filter((j) => j.attempts > 1)).toMatchObject([
    {
      role: "risk",
      state: "completed",
      attempts: 3,
      accepted: 1,
      rejected: ["No quote was found on the line it names"],
    },
  ]);
  const graph = await shared.graph.getGraph(scope.graphId);
  expect(graph.nodes.map((n) => n.title).sort()).toEqual(["Network access", "Private networking"]);
  expect(graph.nodes.find((n) => n.type === "constraint")?.topicId).toBe(
    graph.nodes.find((n) => n.type === "topic")?.id,
  );
  f.close();
});

test.each([4, 20])("20 items, %i workers: a slow job cannot block other topics", async (limit) => {
  const slow = Promise.withResolvers<void>();
  const start = Promise.withResolvers<void>();
  let themes = 0;
  let working = 0;
  let peak = 0;
  const f = await fixture(async ({ prompt, instructions }) => {
    if (instructions.startsWith("You triage"))
      return { ...triage, expects: ["commitment", "decision"] };
    if (!prompt.startsWith("Assignment: extract only topic")) return { changes: [] };
    const index = ++themes;
    peak = Math.max(peak, ++working);
    await (index === 1 ? slow.promise : start.promise);
    working--;
    return theme;
  }, limit);
  const turns = await Promise.all(Array.from({ length: 20 }, (_, i) => f.turn(i)));
  const pending = [];
  for (const turn of turns) {
    pending.push(f.board.live(f.scope, turn, []));
    await until(() => f.entries().some((j) => j.item === turn.id && j.role === "theme"));
  }
  await until(
    () => f.entries().filter((j) => j.role === "theme").length === 20 && themes === limit,
  );
  expect(f.entries().filter((j) => j.role === "theme" && j.state === "queued")).toHaveLength(
    20 - limit,
  );
  start.resolve();
  await until(() => f.entries().some((j) => j.role === "decision" && j.state === "completed"));
  slow.resolve();
  await Promise.all(pending);
  expect(peak).toBe(limit);
  expect(
    new Set(
      f
        .entries()
        .filter((j) => j.role === "theme")
        .map((j) => j.card),
    ).size,
  ).toBe(1);
  expect(themes).toBe(20);
  expect(f.entries().filter((j) => j.role === "action" && j.state === "completed")).toHaveLength(
    20,
  );
  expect((await f.shared.graph.getGraph(f.scope.graphId)).nodes).toHaveLength(1);
  f.close();
});

test("one sessionless Triage decision fans out to two specialists on a known topic", async () => {
  const f = await fixture(({ instructions }) => {
    if (instructions.startsWith("You triage")) throw new Error("Unexpected chat triage");
    return { changes: [] };
  });
  try {
    await f.turn(1);
    const base = {
      graphId: f.scope.graphId,
      evidence: [{ sessionId: f.session.id, captionId: "1", quote }],
    };
    const topic = await f.shared.graph.createNode({ ...base, type: "topic", title: "Network" });
    await f.shared.graph.createNode({
      ...base,
      type: "question",
      topicId: topic.id,
      title: "Which network?",
    });
    f.enableDecisions((name) => (["n1", "decision", "risk", "wake"].includes(name) ? 0.98 : 0.02));
    const jobs = await f.board.live(
      f.scope,
      await f.turn(2, "We chose private networking but it may fail"),
      [],
    );
    expect(f.decisions).toHaveLength(1);
    expect(f.decisions[0]).toMatchObject({
      gitHubToken: "fake:synthetic",
      model: "synthetic-decisions",
    });
    expect(jobs.map((j) => j.role)).toEqual(["triage", "decision", "risk"]);
    expect(jobs[0]).toMatchObject({
      attempts: 1,
      model: "synthetic-decisions",
      result: "extract_now",
    });
    expect(f.board.wakeConnect(f.scope.sessionId)).toBe(true);
  } finally {
    f.close();
  }
});

test("uncertain Triage is charged separately and retried once with chat", async () => {
  const f = await fixture(() => ({ ...triage, route: "skip" }));
  try {
    f.enableDecisions(() => 0.5);
    const jobs = await f.board.live(f.scope, await f.turn(1, "Hi"), []);
    expect(f.decisions).toHaveLength(1);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ attempts: 2, state: "completed", result: "skip" });
  } finally {
    f.close();
  }
});

test("a refused account cannot fall through to chat or general extraction", async () => {
  const f = await fixture(() => triage);
  try {
    f.enableDecisions(() => {
      throw Object.assign(new Error("Rejected"), { data: { kind: "unauthenticated" } });
    });
    const jobs = await f.board.live(f.scope, await f.turn(1), []);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ role: "triage", state: "failed", attempts: 1 });
  } finally {
    f.close();
  }
});

test("a commitment touching a known thread uses only Triage and Action", async () => {
  const calls: string[] = [];
  const text = "I'll send the estimate Friday";
  const f = await fixture(({ instructions, prompt }) => {
    calls.push(prompt);
    if (instructions.startsWith("You triage"))
      return { ...triage, expects: ["commitment", "intention"], touches: ["n1"] };
    return {
      changes: [
        {
          op: "add_node",
          nodeType: "action",
          ref: "$a",
          title: "Send estimate",
          evidence: [{ line: "c1", quote: text }],
        },
      ],
    };
  });
  await f.turn(1);
  const base = {
    graphId: f.scope.graphId,
    evidence: [{ sessionId: f.session.id, captionId: "1", quote }],
  };
  const topic = await f.shared.graph.createNode({
    ...base,
    type: "topic",
    title: "Network planning",
  });
  await f.shared.graph.createNode({
    ...base,
    type: "question",
    title: "Who sends the estimate?",
    topicId: topic.id,
  });
  const jobs = await f.board.live(f.scope, await f.turn(2, text), []);
  expect(calls).toHaveLength(2);
  expect(jobs.map((j) => j.role)).toEqual(["triage", "action"]);
  expect(jobs[1]).toMatchObject({ card: topic.id, accepted: 1 });
  f.close();
});

test.each(["empty", "mixed", "unknown thread", "failed"])(
  "one general extraction for %s triage",
  async (kind) => {
    const f = await fixture(({ instructions }) => {
      if (!instructions.startsWith("You triage")) return theme;
      if (kind === "failed") throw new Error("Triage unavailable");
      if (kind === "mixed") return { ...triage, expects: ["risk", "other"] };
      if (kind === "unknown thread") return { ...triage, expects: ["decision"], touches: ["n99"] };
      return triage;
    });
    const jobs = await f.board.live(f.scope, await f.turn(1), []);
    expect(jobs.map((j) => j.role)).toEqual(["triage", "extract"]);
    expect(jobs[1].accepted).toBe(1);
    f.close();
  },
);

test("a human correction supersedes a stale specialist answer", async () => {
  const release = Promise.withResolvers<void>();
  let actions = 0;
  const f = await fixture(async ({ instructions, prompt }) => {
    if (instructions.startsWith("You triage")) return { ...triage, expects: ["commitment"] };
    if (prompt.startsWith("Assignment: extract only topic")) return theme;
    if (prompt.startsWith("Assignment: extract only action") && ++actions === 1) {
      await release.promise;
      return {
        changes: [
          { op: "add_node", ref: "$a", title: "Stale action", nodeType: "action", evidence },
        ],
      };
    }
    return { changes: [] };
  });
  const pending = f.board.live(f.scope, await f.turn(1), []);
  await until(() => actions === 1);
  const [topic] = (await f.shared.graph.getGraph(f.scope.graphId)).nodes;
  await f.shared.graph.updateNode({
    nodeId: topic.id,
    title: "Corrected topic",
    source: "human",
    rationale: "Corrected by a person",
  });
  release.resolve();
  await pending;
  expect(actions).toBe(2);
  expect(
    f
      .entries()
      .filter((j) => j.role === "action")
      .map((j) => j.state),
  ).toEqual(["superseded", "completed"]);
  expect((await f.shared.graph.getGraph(f.scope.graphId)).nodes.map((n) => n.title)).toEqual([
    "Corrected topic",
  ]);
  f.close();
});

test("a Teams import stays local until requested, then batches nine turns and wraps up with evidence", async () => {
  const calls: string[] = [];
  const f = await fixture(({ instructions }) => {
    calls.push(instructions);
    if (instructions.startsWith("A meeting has ended"))
      return { changes: [], summary: "Network planning" };
    return theme;
  });
  const { transcripts, graph } = f.shared;
  const handlers = createCaptionHandlers({
    source: {
      listMeetings: async () => [],
      watch: async () => {
        throw new Error("Import must not watch a live meeting");
      },
    },
    store: transcripts,
    settings: settingsSqlite(f.db),
    house: housekeepingSqlite(f.db),
  });
  const empty = await transcripts.createEmpty(Date.now());
  await transcripts.updateOccurrence(empty.id, { title: "Planning" });
  const cues = Array.from({ length: 9 }, (_, i) => ({
    speaker: i % 2 ? "Raj" : "Dana",
    text: quote,
    start: i * 5000,
    end: i * 5000 + 2000,
  }));
  const send = (lines: typeof cues) =>
    handlers.importTranscript(
      new Request("http://localhost/api/meetings/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emptyId: empty.id, title: "Teams", cues: lines }),
      }),
    );
  expect((await send([...cues].reverse())).status).toBe(400);
  expect((await transcripts.getOccurrence(empty.id))?.occurrence.kind).toBe("empty");
  expect(await (await send(cues)).json()).toEqual({ id: empty.id });
  expect((await send(cues)).status).toBe(409);
  const saved = (await transcripts.getOccurrence(empty.id))!;
  expect(saved.occurrence).toMatchObject({ title: "Planning", kind: "meeting", captionCount: 9 });
  expect(saved.captions[1].startedAt - saved.occurrence.startedAt).toBe(5000);
  expect(saved.occurrence.endedAt! - saved.occurrence.startedAt).toBe(42000);
  expect(calls).toHaveLength(0);
  const builder = createGraphBuilder({ ...f.shared, board: f.board, keepRoots: async () => [] });
  const job = await builder.start(empty.id);
  await until(() => !builder.building(empty.id));
  expect(await builder.status(empty.id)).toMatchObject({
    state: "done",
    processed: 9,
    failedBatches: 0,
  });
  expect(calls).toHaveLength(3);
  expect(await graph.quotes(job.graphId!)).toContainEqual(
    expect.objectContaining({ speaker: "Dana", quote, captionId: "cue-1" }),
  );
  f.close();
});

test("saved meeting rebuild shows batch and review in the new version only", async () => {
  const f = await fixture(({ instructions }) =>
    instructions.startsWith("A meeting has ended")
      ? { changes: [], summary: "Network planning" }
      : theme,
  );
  await f.turn(1);
  await f.shared.transcripts.endSession(f.session.id, Date.now(), "stopped");
  const builder = createGraphBuilder({ ...f.shared, board: f.board, keepRoots: async () => [] });
  const job = await builder.start(f.scope.occurrenceId);
  await until(() => !builder.building(f.scope.occurrenceId));
  expect((await builder.status(f.scope.occurrenceId)).state).toBe("done");
  const view: BoardSnapshot = await (await f.api()).json();
  expect(view.graphId).toBe(job.graphId!);
  expect(view.entries.map((j) => j.role)).toEqual(["extract", "wrap_up"]);
  expect(f.entries()).toHaveLength(0);
  f.close();
});
