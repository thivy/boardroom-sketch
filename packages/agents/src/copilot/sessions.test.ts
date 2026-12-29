import { expect, test, afterEach } from "bun:test";
import { agentRoles, type OccurrenceTranscript, type Turn } from "@app/contracts";
import { agentsFor } from "@app/agents/copilot/index";
import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
afterEach(restoreCopilot);

test("topic decisions preserve aliases, with chat for uncertain, oversized or custom comparisons", async () => {
  const { agents, agentsFor, opened, decisions, enableDecisions } = fakeCopilot(() => ({
    matches: [],
  }));
  const topic = {
    type: "topic" as const,
    status: "active",
    startedAt: 1,
    topicRoot: null,
    nodeId: "a",
  };
  const input = {
    fresh: [{ ...topic, occurrenceId: 2, title: "Budget", rootId: "current" }],
    before: [{ ...topic, occurrenceId: 1, title: "Spend cap", rootId: "past" }],
  };
  enableDecisions(() => 0.97);
  const answer = await agents.compareTopics(input);
  expect(answer.modelUse).toMatchObject({
    model: "synthetic-decisions",
    source: "Decision model",
    effort: undefined,
  });
  const [match] = answer.value.matches;
  expect(answer.context.aliases.resolve(match.now)).toBe("current");
  expect(answer.context.aliases.resolve(match.before)).toBe("past");
  expect(opened).toHaveLength(0);
  enableDecisions(() => 0.6, 1);
  expect((await agents.compareTopics(input)).value.matches).toEqual([]);
  await agents.compareTopics({ ...input, before: [...input.before, ...input.before] });
  const custom = agentsFor(
    { host: "example.invalid", login: "test" },
    {
      workspace: null,
      overrides: { compareTopics: "synthetic" },
    },
  );
  await custom.compareTopics(input);
  expect(decisions).toHaveLength(2);
  expect(opened).toHaveLength(3);
  expect(opened.at(-1)?.model).toBe("synthetic");
});

test("photo requests omit unsupported Claude bounds but enforce them on replies", async () => {
  const pin = { x: 0, y: 0, w: 0.2, h: 0.2, angle: 0, text: "Demo", votes: 0, next: [] };
  let pins = [pin];
  const schemas: unknown[] = [];
  fakeCopilot(({ responseSchema }) => {
    schemas.push(responseSchema);
    return { title: "Board", kind: "post-its", marks: [], pins, insights: [] };
  });
  const agents = agentsFor({ host: "example.invalid", login: "demo" });
  const read = () => agents.readPostIts({ jpegBase64: "synthetic" });
  expect((await read()).value.pins).toEqual([pin]);
  expect(schemas[0]).toHaveProperty("properties.marks.items.properties.points");
  expect(JSON.stringify(schemas[0])).not.toMatch(
    /"(maxItems|minimum|maximum|exclusiveMinimum|exclusiveMaximum)":/,
  );
  pins = Array(201).fill(pin);
  await expect(read()).rejects.toThrow("Invalid Copilot response at pins: too_big");
  pins = [{ ...pin, votes: -1 }];
  await expect(read()).rejects.toThrow("Invalid Copilot response at pins.0.votes: too_small");
});

test("all agents use the bound identity and restricted settings; only Ask resumes", async () => {
  let response: unknown;
  const cancel = new AbortController();
  function check(schema: unknown) {
    if (!schema || typeof schema !== "object") return;
    if ("properties" in schema && schema.properties && typeof schema.properties === "object") {
      expect("required" in schema && schema.required).toEqual(
        expect.arrayContaining(Object.keys(schema.properties)),
      );
      expect("additionalProperties" in schema && schema.additionalProperties).toBe(false);
    }
    for (const child of Object.values(schema)) check(child);
  }
  const { opened, closed, resumed, abort } = fakeCopilot(({ responseSchema }) => {
    if (responseSchema) check(responseSchema);
    if (response === cancel) cancel.abort();
    return response;
  });
  const selected = { host: "example.invalid", login: "first" };
  const agents = agentsFor(selected, { workspace: "synthetic", overrides: {}, effort: "high" });
  selected.login = "second";
  const turn: Turn = {
    id: "1",
    sessionId: 1,
    speaker: "A",
    speakerId: "a",
    lines: [{ id: "1", text: "Test" }],
    startedAt: 0,
    endedAt: 1,
  };
  const meeting = {
    turns: [turn],
    graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
    removed: [],
    quotes: [],
  };
  response = { route: "batch", expects: [], touches: [], wakeConnect: false };
  await agents.triage({ ...meeting, turn, earlier: [] });
  response = { changes: [], summary: "Done" };
  await agents.extract({ ...meeting, touches: [] });
  await agents.connect(meeting);
  await agents.wrapUp(meeting);
  response = { matches: [], themes: [] };
  await agents.compareTopics({ fresh: [], before: [] });
  await agents.findThemes({ topics: [] });
  response = { question: "Why?" };
  await agents.nudge({ said: "Test", asked: [] });
  response = { kind: "none", pins: [], insights: [] };
  await agents.readPostIts({ jpegBase64: "synthetic" });
  response = { ideas: [] };
  await agents.assessIdea({ ideas: [], existing: [] });
  response = {
    title: "Test",
    audience: "Guests",
    does: ["Pay"],
    mainScreen: "Cart",
    look: "Plain",
    assumptions: [],
  };
  await agents.writeBrief({ title: "Test", lines: [] });
  response = { suggestions: [] };
  await agents.listen({ title: "Test", mainScreen: "Cart", lines: [], already: [] });
  const progress: string[] = [];
  const demo = await agents.buildDemo({
    task: { kind: "repair", html: "Test", problems: [] },
    libraries: [],
    visual: false,
    onProgress: (text) => progress.push(text),
  });
  expect(progress).toEqual(["one", "onetwo"]);
  expect(demo.text).toBe("onetwo");
  const demoSession = opened.at(-1);
  expect(closed.size).toBe(agentRoles.length - 1);

  const transcript: OccurrenceTranscript = {
    occurrence: {
      id: 1,
      meetingId: "test",
      kind: "meeting",
      title: "Test",
      startedAt: 0,
      endedAt: null,
      captionCount: 0,
      sessions: [],
      speakers: [],
    },
    captions: [],
    gaps: [],
  };
  const chat = await agents.ask(transcript);
  const chatId = opened.at(-1)?.sessionId;
  if (!chatId) throw new Error("Ask did not create a resumable session");
  expect(opened.length).toBe(agentRoles.length);
  expect(closed.size).toBe(opened.length - 1);
  await chat.close();
  await (await agents.ask(transcript)).close();
  expect(resumed).toHaveLength(1);
  expect(resumed[0]).toBe(chatId);
  response = {};
  await expect(agents.nudge({ said: "Test", asked: [] })).rejects.toThrow(
    "Invalid Copilot response",
  );
  response = cancel;
  await expect(agents.connect(meeting, cancel.signal)).rejects.toThrow();
  expect(abort).toHaveBeenCalledTimes(1);
  await (await agentsFor(selected).ask(transcript)).close();
  expect(resumed).toHaveLength(1);
  expect(closed.size).toBe(opened.length);
  for (const options of opened) {
    expect(options.model).toBe(options === opened.at(-1) ? "claude-sonnet-5.6" : "synthetic");
    expect(options.inference?.reasoningEffort).toBe(options === opened.at(-1) ? "medium" : "high");
    const login = options === opened.at(-1) ? "second" : "first";
    expect(options.github).toEqual({ login, token: `fake:${login}` });
    expect(options.permissions.onRequest()).toEqual({ kind: "reject" });
    expect(options.tools.excludedTools).toEqual(["builtin:*", "mcp:*", "custom:*"]);
    expect(options.workingDirectory).toBe("isolated");
    expect(options.events.streaming).toBe(
      options.systemMessage.mode === "append" || options === demoSession,
    );
  }
});
