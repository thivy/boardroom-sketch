import { prepareDemo } from "./build-demo/agent";
import { expect, expectTypeOf, test } from "bun:test";
import type { StructuredModel } from "@app/contracts";
import type { AgentResult } from "./index";
import { bindStructured, definitions } from "./testing";

test("agent deadlines reach the model but local evidence maps do not", async () => {
  const timeouts: (number | undefined)[] = [];
  const model: StructuredModel = {
    async complete(request, signal) {
      timeouts.push(request.timeoutMs);
      expect(signal).toBeDefined();
      expect(request).not.toHaveProperty("labels");
      expect(request).not.toHaveProperty("graph");
      return { value: { changes: [], summary: "" }, durationMs: 1 };
    },
  };
  const input = {
    graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
    turns: [],
    quotes: [],
    removed: [],
  };
  await bindStructured(model).extract({ ...input, touches: [] });
  await bindStructured(model).connect(input);
  await bindStructured(model).wrapUp(input);
  const stop = new AbortController();
  stop.abort();
  await expect(bindStructured(model).connect(input, stop.signal)).rejects.toThrow();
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
  const { value } = await bindStructured(reply(brief)).writeBrief(input);
  expect(value).toMatchObject({ title: "Checkout", does: ["Pay"], assumptions: [] });
  await expect(
    bindStructured(reply({ ...brief, does: [" "] })).writeBrief(input),
  ).rejects.toThrow();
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
  const build = (task: import("./index").BuildTask) => {
    const { instructions, prompt } = prepareDemo({ ...input, task });
    expect(instructions).toContain("Visual-note brief:");
    expect(prompt).toContain("https://example.test/ui.js");
    prompts.push(prompt);
  };
  build({
    kind: "revise",
    brief,
    lines: [],
    names: [],
    html: "First draft",
    request: "Move the button",
  });
  build({ kind: "repair", html: "Second draft", problems: ["Missing button"] });
  expect(prompts[0]).toContain("Move the button");
  expect(prompts[0]).toContain("First draft");
  expect(prompts[1]).toContain("Missing button");
  expect(prompts[1]).toContain("Second draft");
});

const reply = (value: unknown): StructuredModel => ({
  async complete() {
    return { value, durationMs: 3, model: "synthetic" };
  },
});

test("Copilot schemas require every property, including nested arrays and change variants", () => {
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
  for (const agent of Object.values(definitions)) if ("schema" in agent) check(agent.schema);
});

test("Post-it results are typed and checked before they reach the board", async () => {
  const input = { jpegBase64: "synthetic" };
  const pin = { x: 0, y: 0, w: 0.5, h: 0.5, text: "  Pilot  ", votes: 1, angle: 0, next: [] };
  const board = { kind: "post-its", pins: [pin], insights: [] };
  const answer = await bindStructured(reply(board)).readPostIts(input);
  expectTypeOf(answer.value.kind).toEqualTypeOf<"post-its" | "none">();
  expectTypeOf(answer.value.pins[0].next).toEqualTypeOf<number[]>();
  expect(answer.value.pins[0].text).toBe("Pilot");
  expect(answer.model).toBe("synthetic");
  await expect(
    bindStructured(reply({ ...board, pins: [{ ...pin, next: ["wrong"] }] })).readPostIts(input),
  ).rejects.toThrow("pins.0.next.0");
});

test("only review agents can merge, and only Wrap up requires a summary", async () => {
  const model = reply({
    changes: [{ op: "merge", keep: "n1", drop: "n2", because: "duplicate", evidence: [] }],
  });
  const input = {
    graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
    turns: [],
    quotes: [],
    removed: [],
  };
  const answer = await bindStructured(model).connect(input);
  expectTypeOf<AgentResult<"extract">["changes"][number]["op"]>().toEqualTypeOf<
    "add_node" | "add_edge" | "set_status" | "update_node" | "link_person" | "add_evidence"
  >();
  expect(answer.value.changes[0].op).toBe("merge");
  await expect(bindStructured(model).extract({ ...input, touches: [] })).rejects.toThrow(
    "changes.0",
  );
  await expect(bindStructured(model).wrapUp(input)).rejects.toThrow("summary");
});
