import { expect, expectTypeOf, test, afterEach } from "bun:test";
import type { AgentResult } from "@app/agents/index";
import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
afterEach(restoreCopilot);
test("agent deadlines reach the model but local evidence maps do not", async () => {
  const timeouts: (number | undefined)[] = [];
  const { agents } = fakeCopilot((request) => {
    timeouts.push(request.timeoutMs);
    expect(request).not.toHaveProperty("labels");
    expect(request).not.toHaveProperty("graph");
    return { changes: [], summary: "" };
  });
  const input = {
    graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
    turns: [],
    quotes: [],
    removed: [],
  };
  await agents.extract({ ...input, touches: [] });
  await agents.connect(input);
  await agents.wrapUp(input);
  const stop = new AbortController();
  stop.abort();
  await expect(agents.connect(input, stop.signal)).rejects.toThrow();
  expect(timeouts).toEqual([120_000, 180_000, 180_000]);
});

test("Write brief cleans the reply and rejects a list with no usable actions", async () => {
  const input = { title: "Guest checkout", lines: [{ text: "Skip sign-in" }] };
  const brief = {
    title: "  Checkout ",
    audience: " Guests ",
    does: ["  ", " Pay "],
    assumptions: [" "],
    look: " Simple ",
    mainScreen: " Cart ",
  };
  const { agents } = fakeCopilot(() => brief);
  const { value } = await agents.writeBrief(input);
  expect(value).toMatchObject({ title: "Checkout", does: ["Pay"], assumptions: [] });
  brief.does = [" "];
  await expect(agents.writeBrief(input)).rejects.toThrow();
});

test("Build demo sends revision and repair requests with the approved library list and visual safeguards", async () => {
  const input = {
    visual: true,
    libraries: [{ name: "Example", use: "Test", urls: ["https://example.test/ui.js"] }],
  };
  const brief = {
    title: "Checkout",
    audience: "Guests",
    does: ["Pay"],
    assumptions: [],
    look: "Simple",
    mainScreen: "Cart",
  };
  const prompts: string[] = [];
  const { agents } = fakeCopilot(({ instructions, prompt }) => {
    expect(instructions).toContain("Visual-note brief:");
    expect(prompt).toContain("https://example.test/ui.js");
    prompts.push(prompt);
  });
  await agents.buildDemo({
    ...input,
    task: {
      kind: "revise",
      brief,
      lines: [],
      names: [],
      html: "First draft",
      request: "Move the button",
    },
  });
  await agents.buildDemo({
    ...input,
    task: { kind: "repair", html: "Second draft", problems: ["Missing button"] },
  });
  expect(prompts[0]).toContain("Move the button");
  expect(prompts[0]).toContain("First draft");
  expect(prompts[1]).toContain("Missing button");
  expect(prompts[1]).toContain("Second draft");
});

test("Post-it results are typed and checked before they reach the board", async () => {
  const input = { jpegBase64: "synthetic" };
  const pin = { x: 0, y: 0, w: 0.5, h: 0.5, text: "  Pilot  ", votes: 1, angle: 0, next: [] };
  const board = { kind: "post-its", pins: [pin], insights: [] };
  const { agents } = fakeCopilot(() => board);
  const answer = await agents.readPostIts(input);
  expectTypeOf(answer.value.kind).toEqualTypeOf<"post-its" | "none">();
  expectTypeOf(answer.value.pins[0].next).toEqualTypeOf<number[]>();
  expect(answer.value.pins[0].text).toBe("Pilot");
  expect(answer.model).toBe("claude-sonnet-5.6");
  const bad = fakeCopilot(() => ({ ...board, pins: [{ ...pin, next: ["wrong"] }] }));
  await expect(bad.agents.readPostIts(input)).rejects.toThrow("pins.0.next.0");
});

test("only review agents can merge, and only Wrap up requires a summary", async () => {
  const { agents } = fakeCopilot(() => ({
    changes: [{ op: "merge", keep: "n1", drop: "n2", because: "duplicate", evidence: [] }],
  }));
  const input = {
    graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
    turns: [],
    quotes: [],
    removed: [],
  };
  const answer = await agents.connect(input);
  expectTypeOf<AgentResult<"extract">["changes"][number]["op"]>().toEqualTypeOf<
    "add_node" | "add_edge" | "set_status" | "update_node" | "link_person" | "add_evidence"
  >();
  expect(answer.value.changes[0].op).toBe("merge");
  await expect(agents.extract({ ...input, touches: [] })).rejects.toThrow("changes.0");
  await expect(agents.wrapUp(input)).rejects.toThrow("summary");
});
