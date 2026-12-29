import { afterEach, expect, test } from "bun:test";
import {
  DEFAULT_MODEL,
  agentRoles,
  modelChoice,
  effortChoice,
  type ModelView,
} from "@app/contracts";
import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
import { modelCatalog, workspaceAgents } from "@app/agents/copilot";
import { createModelHandler } from "@app/features/settings/server";
import { createThemeReview } from "@app/features/graph/server";
import { createChatHandlers } from "@app/features/chat/server";
import {
  agentModelsSqlite,
  openDatabase,
  transcriptsSqlite,
  seriesSqlite,
  graphSqlite,
  pipelineLogSqlite,
  chatsSqlite,
} from "@app/storage-sqlite";

afterEach(restoreCopilot);

test("saved decision overrides select the account's RPC model, never a chat session model", async () => {
  using db = openDatabase({ path: ":memory:" });
  const store = agentModelsSqlite(db);
  const active = { require: async () => ({ host: "example.invalid", login: "demo" }) };
  const { enableDecisions, decisions, opened } = fakeCopilot(() => ({ ideas: [] }));
  enableDecisions(() => 0.99);
  const handle = createModelHandler(active, store, modelCatalog);
  const url = "http://app/api/agent-models?account=example.invalid/demo&";
  const submit = (profile: unknown, scope = "scope=home") =>
    handle(
      new Request(url + scope, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile }),
      }),
    );
  const initial: ModelView = await (await handle(new Request(url + "scope=home"))).json();
  expect(initial.options.filter((o) => o.decision).map((o) => o.id)).toEqual([
    "synthetic-decisions",
    "another-decision",
  ]);
  const decision = "another-decision";
  const profile = {
    revision: 0,
    workspace: "synthetic",
    overrides: { triage: decision, compareTopics: decision, assessIdea: decision },
  };
  expect((await submit({ ...profile, workspace: decision })).status).toBe(409);
  expect((await submit({ ...profile, overrides: { extract: decision } })).status).toBe(409);
  expect((await submit(profile)).status).toBe(200);
  const { id } = await transcriptsSqlite(db).createEmpty(1);
  const agents = await workspaceAgents(active, store).openAgents(id, true);
  await agents.screenActions(["Interactive checkout"], () => {});
  expect(decisions[0]?.model).toBe(decision);
  await agents.assessIdea({ ideas: [], existing: [] });
  expect(opened[0].model).toBe("synthetic");
  expect(
    (
      await submit(
        { revision: 0, workspace: null, overrides: { assessIdea: "synthetic-decisions" } },
        `occurrence=${id}`,
      )
    ).status,
  ).toBe(200);
  await agents.screenActions(["Interactive checkout"], () => {});
  expect(decisions[1]?.model).toBe("synthetic-decisions");
});

test("Home snapshots are per account and only apply to items created after saving", async () => {
  using db = openDatabase({ path: ":memory:" });
  const store = agentModelsSqlite(db);
  const transcripts = transcriptsSqlite(db);
  const account = "example.invalid/demo";
  const active = { require: async () => ({ host: "example.invalid", login: "demo" }) };
  const { opened } = fakeCopilot(
    () => ({ themes: [] }),
    [
      { id: "auto", vision: true },
      { id: "another", name: "Auto", vision: true },
      { id: DEFAULT_MODEL, vision: true, efforts: ["low", "medium", "high"] },
      { id: "fast", vision: true, efforts: ["low", "medium", "high"] },
    ],
  );
  const handle = createModelHandler(active, store, modelCatalog);
  const home = `http://app/api/agent-models?account=${account}&scope=home`;
  const submit = (profile: unknown, url = home) =>
    handle(
      new Request(url, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile }),
      }),
    );
  const initial: ModelView = await (await handle(new Request(home))).json();
  expect(initial.options.map((o) => o.id)).toEqual([DEFAULT_MODEL, "fast"]);
  expect(agentRoles.every((role) => modelChoice(initial.profile, role) === DEFAULT_MODEL)).toBe(
    true,
  );
  const before = await transcripts.createEmpty(1);
  const profile = {
    revision: 0,
    workspace: DEFAULT_MODEL,
    overrides: { findThemes: "fast" },
    effort: "medium",
    efforts: { findThemes: "low" },
  };
  expect((await submit({ ...profile, workspace: "auto" })).status).toBe(400);
  expect((await submit({ ...profile, efforts: { findThemes: "unsupported" } })).status).toBe(409);
  expect((await submit(profile)).status).toBe(200);
  expect((await submit(profile)).status).toBe(409);
  const after = await transcripts.createEmpty(2);
  expect(
    (await submit({ ...profile, revision: 1, overrides: {}, effort: "high", efforts: {} })).status,
  ).toBe(200);
  const next = await transcripts.startSession(
    { id: "thought:test", title: "Thought" },
    3,
    "thought",
  );
  expect(modelChoice(store.get(account, before.id), "findThemes")).toBe(DEFAULT_MODEL);
  expect(modelChoice(store.get("example.invalid/other", after.id), "findThemes")).toBe(
    DEFAULT_MODEL,
  );
  expect(effortChoice(store.get(account, next.occurrenceId), "findThemes")).toBe("high");
  const { openAgents } = workspaceAgents(active, store);
  const live = await openAgents(after.id, true);
  await live.findThemes({ topics: [] });
  expect(opened[0]).toMatchObject({ model: "fast", inference: { reasoningEffort: "low" } });
  const item = `http://app/api/agent-models?account=${account}&occurrence=${after.id}`;
  const local = { workspace: null, revision: 0, overrides: {}, efforts: { findThemes: "high" } };
  expect((await submit(local, item)).status).toBe(200);
  await live.findThemes({ topics: [] });
  expect(opened[1]).toMatchObject({ model: "fast", inference: { reasoningEffort: "high" } });
  expect(store.recent(account, after.id)[0].effort).toBe("high");
  expect((await submit({ ...local, revision: 1, efforts: {} }, item)).status).toBe(200);
  expect(effortChoice(agentModelsSqlite(db).get(account, after.id), "findThemes")).toBe("low");
});

test("meetings and thoughts in one workspace keep independent defaults, live changes and activity", async () => {
  const first = openDatabase({ path: ":memory:" });
  try {
    const active = { require: async () => ({ host: "example.invalid", login: "demo" }) };
    const account = "example.invalid/demo";
    const a = agentModelsSqlite(first);
    const transcripts = transcriptsSqlite(first);
    const { occurrenceId: meeting } = await transcripts.startSession(
      { id: "a", title: "Example" },
      1000,
    );
    const { occurrenceId: thought } = await transcripts.startSession(
      { id: "thought:b", title: "Example" },
      1000,
      "thought",
    );
    const { openAgents } = workspaceAgents(active, a);
    const { opened } = fakeCopilot(
      () => ({ themes: [] }),
      [
        { id: "fast", vision: true },
        { id: "deep", vision: true },
      ],
    );
    a.save(account, meeting, { revision: 0, workspace: "fast", overrides: {} });
    expect(a.get(account, thought).revision).toBe(0);
    a.save(account, thought, { revision: 0, workspace: "deep", overrides: {} });
    const live = await openAgents(meeting, true);
    for (const agents of [live, await openAgents(thought), live]) {
      await agents.findThemes({ topics: [] });
    }
    expect(opened.map((session) => session.model)).toEqual(["fast", "deep", "fast"]);
    expect(a.recent(account, meeting)[0].model).toBe("fast");
    expect(a.recent(account, thought)[0].model).toBe("deep");
    a.save(account, meeting, { revision: 1, workspace: "deep", overrides: {} });
    await live.findThemes({ topics: [] });
    expect(opened.at(-1)?.model).toBe("deep");
    expect(a.get(account, thought).revision).toBe(1);
  } finally {
    first.close();
  }
});

test("a theme preview reads saved topics and only replaces the previous reading after approval", async () => {
  const db = openDatabase({ path: ":memory:" });
  try {
    const transcripts = transcriptsSqlite(db);
    const graph = graphSqlite(db);
    const series = seriesSqlite(db);
    const active = { require: async () => ({ host: "example.invalid", login: "demo" }) };
    const { openAgents } = workspaceAgents(active, agentModelsSqlite(db));
    const review = createThemeReview(
      { series, transcripts, log: pipelineLogSqlite(db), openAgents },
      active,
    );
    const names = ["Late deliveries", "Delivery dates", "Stock levels", "Checkout promises"];
    const roots = [];
    for (const [i, title] of names.entries()) {
      const at = (i + 1) * 86400000;
      const session = await transcripts.startSession({ id: "weekly", title: "Weekly" }, at);
      await transcripts.saveCaption(session.id, {
        id: "a",
        speaker: "A",
        speakerId: "a",
        text: `Private words about ${title}`,
        at,
      });
      await transcripts.endSession(session.id, at + 1000, "stopped");
      const { id: graphId } = await graph.ensureGraph(session.occurrenceId);
      const node = await graph.createNode({
        graphId,
        type: "topic",
        title,
        evidence: [{ sessionId: session.id, captionId: "a", quote: title }],
      });
      roots.push(node.rootId);
    }
    await series.replaceThemes("weekly", [
      { title: "Existing", reason: "Test", topicRoots: roots.slice(0, 2) },
    ]);
    const { opened } = fakeCopilot(({ prompt }) => {
      expect(prompt).not.toContain("Private words");
      return {
        themes: [
          {
            title: "Delivery risks",
            reason: "Promises depend on stock",
            topics: [names[0], names[3]],
          },
        ],
      };
    });
    const call = (action: string, token?: string) =>
      review(
        new Request("http://app/api/graph/series?occurrence=1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, token }),
        }),
      );
    const response = await call("preview");
    expect(response.status).toBe(200);
    const { token } = await response.json();
    expect((await series.themes("weekly"))[0].title).toBe("Existing");
    expect((await call("apply", token)).status).toBe(200);
    expect((await series.themes("weekly"))[0].title).toBe("Delivery risks");
    expect((await call("apply", token)).status).toBe(409);
    db.exec("UPDATE occurrences SET confidential = 1 WHERE id = 1");
    expect((await call("preview")).status).toBe(409);
    expect(opened).toHaveLength(1);
  } finally {
    db.close();
  }
});

test("Ask keeps prior messages readable without resuming them under a different model", async () => {
  const db = openDatabase({ path: ":memory:" });
  try {
    const transcripts = transcriptsSqlite(db);
    const { occurrenceId } = await transcripts.startSession({ id: "test", title: "Example" }, 1000);
    const account = { require: async () => ({ host: "example.invalid", login: "demo" }) };
    const store = agentModelsSqlite(db);
    const chats = chatsSqlite(db);
    const identity = "example.invalid/demo";
    const { opened, resumed } = fakeCopilot(
      () => "",
      [
        { id: "old", vision: true },
        { id: "new", vision: true },
      ],
    );
    const handler = createChatHandlers({
      account,
      transcripts,
      chats,
      forgetAsk: async () => {},
      ...workspaceAgents(account, store),
    });
    const send = async (model: string, choice?: string) => {
      const response = await handler.send(
        new Request("http://app/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ occurrenceId, message: "Test", identity, model, choice }),
        }),
      );
      await response.text();
      return response.status;
    };
    store.save(identity, occurrenceId, { revision: 0, workspace: "old", overrides: {} });
    expect(await send("old")).toBe(200);
    store.save(identity, occurrenceId, { revision: 1, workspace: "new", overrides: {} });
    expect(await send("new")).toBe(409);
    expect(await send("new", "continue")).toBe(200);
    expect(await send("new", "new")).toBe(200);
    expect(opened.map((o) => o.model)).toEqual(["old", "new"]);
    expect(opened[0].sessionId).not.toBe(opened[1].sessionId);
    expect(resumed).toHaveLength(0);
    expect(
      (await chats.list(occurrenceId, identity))
        .filter((m) => m.role === "user")
        .map((m) => m.model),
    ).toEqual(["old", "old", "new"]);
  } finally {
    db.close();
  }
});

test("reviewed choices reach the right job without leaking across accounts or changing running work", async () => {
  const db = openDatabase({ path: ":memory:" });
  try {
    let login = "work";
    const active = { require: async () => ({ host: "example.invalid", login }) };
    const store = agentModelsSqlite(db);
    const handle = createModelHandler(active, store, modelCatalog);
    const { openAgents } = workspaceAgents(active, store);
    const models = [
      { id: "text", vision: false },
      { id: "photo", vision: true },
    ];
    const { opened } = fakeCopilot(() => ({ themes: [] }), models);
    const { occurrenceId } = await transcriptsSqlite(db).startSession(
      { id: "test", title: "Example" },
      1000,
    );
    const url = `http://app/api/agent-models?account=example.invalid/work&occurrence=${occurrenceId}`;
    expect(
      (await handle(new Request("http://app/api/agent-models?account=example.invalid/work")))
        .status,
    ).toBe(400);
    expect((await handle(new Request(url + "99"))).status).toBe(404);
    const save = (profile: unknown) =>
      handle(
        new Request(url, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile }),
        }),
      );
    const profile = {
      revision: 0,
      workspace: "text",
      overrides: { readPostIts: "photo", findThemes: "photo" },
    };
    expect((await save({ ...profile, overrides: {} })).status).toBe(409);
    expect((await save({ ...profile, overrides: { madeUp: null } })).status).toBe(400);
    expect((await save(profile)).status).toBe(200);
    expect((await save(profile)).status).toBe(409);
    expect(opened).toHaveLength(0);
    const old = await openAgents(occurrenceId);
    expect(
      (await save({ ...profile, revision: 1, overrides: { readPostIts: "photo" } })).status,
    ).toBe(200);
    await old.findThemes({ topics: [] });
    const current = await openAgents(occurrenceId);
    await current.findThemes({ topics: [] });
    expect(opened.map((o) => o.model)).toEqual(["photo", "text"]);
    expect(agentModelsSqlite(db).recent("example.invalid/work", occurrenceId)[0]).toMatchObject({
      model: "text",
      role: "findThemes",
      source: "Item default",
    });
    models.shift();
    await expect(current.findThemes({ topics: [] })).rejects.toThrow("unavailable");
    login = "other";
    await expect(old.findThemes({ topics: [] })).rejects.toThrow("account changed");
    expect((await handle(new Request(url))).status).toBe(409);
    expect(store.get("example.invalid/other", occurrenceId).revision).toBe(0);
    expect(opened).toHaveLength(2);
  } finally {
    db.close();
  }
});
