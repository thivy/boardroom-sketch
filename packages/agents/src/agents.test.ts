import { expect, expectTypeOf, test } from "bun:test";
import type { StructuredModel } from "@app/contracts";
import { agents, type AgentResult } from "./index";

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
  for (const agent of Object.values(agents)) if ("schema" in agent) check(agent.schema);
});

test("Post-it results are typed and checked before they reach the board", async () => {
  const input = { jpegBase64: "synthetic" };
  const pin = { x: 0, y: 0, w: 0.5, h: 0.5, text: "  Pilot  ", votes: 1, angle: 0, next: [] };
  const board = { kind: "post-its", pins: [pin], insights: [] };
  const answer = await agents.readPostIts.run(reply(board), input);
  expectTypeOf(answer.value.kind).toEqualTypeOf<"post-its" | "none">();
  expectTypeOf(answer.value.pins[0].next).toEqualTypeOf<number[]>();
  expect(answer.value.pins[0].text).toBe("Pilot");
  expect(answer.model).toBe("synthetic");
  await expect(
    agents.readPostIts.run(reply({ ...board, pins: [{ ...pin, next: ["wrong"] }] }), input),
  ).rejects.toThrow("pins.0.next.0");
});

test("only review agents can merge, and only Wrap up requires a summary", async () => {
  const model = reply({
    changes: [{ op: "merge", keep: "n1", drop: "n2", because: "duplicate", evidence: [] }],
  });
  const input = { prompt: "Synthetic meeting" };
  const answer = await agents.connect.run(model, input);
  expectTypeOf<AgentResult<"extract">["changes"][number]["op"]>().toEqualTypeOf<
    "add_node" | "add_edge" | "set_status" | "update_node" | "link_person" | "add_evidence"
  >();
  expect(answer.value.changes[0].op).toBe("merge");
  await expect(agents.extract.run(model, input)).rejects.toThrow("changes.0");
  await expect(agents.wrapUp.run(model, input)).rejects.toThrow("summary");
});
