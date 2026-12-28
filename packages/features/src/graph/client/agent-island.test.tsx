import type { BoardEntry } from "@app/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test } from "bun:test";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";
import { discoveries, summarize } from "@app/features/graph/client/board-activity";

function job(id: number, role: BoardEntry["role"], state: BoardEntry["state"]): BoardEntry {
  return {
    id,
    graphId: 1,
    occurrenceId: 2,
    sessionId: 3,
    role,
    state,
    card: "topic",
    revision: "4",
    item: "turn",
    title: "Network access",
    evidence: ["Sam: Use private networking."],
    attempts: 1,
    started: 1000,
    finished: null,
    accepted: 0,
    rejected: [],
  };
}

test("only running instances contribute to activity and only newly accepted changes are announced", () => {
  const entries = [
    job(1, "theme", "running"),
    job(2, "theme", "running"),
    job(3, "risk", "running"),
    job(4, "risk", "queued"),
  ];
  const summary = summarize(entries);
  expect(summary.working).toBe(3);
  expect(summary.queued).toBe(1);
  expect(summary.active.get("theme")).toHaveLength(2);
  const before = { entries, graphId: 1, now: 2000 };
  const next = {
    entries: [
      { ...job(1, "theme", "completed"), rejected: ["Duplicate"] },
      { ...job(3, "risk", "completed"), accepted: 2 },
      job(4, "risk", "failed"),
    ],
    graphId: 1,
    now: 3000,
  };
  expect(discoveries(before, next)).toMatchObject({ count: 2, id: 3 });
  expect(discoveries(undefined, next)).toBeUndefined();
  expect(discoveries(next, next)).toBeUndefined();
  expect(discoveries(before, { ...next, graphId: 5 })).toBeUndefined();
});

test("agent activity opens a failed assignment, exposes its source and follows work backwards", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  const realFetch = globalThis.fetch;
  globalThis.AbortController = window.AbortController;
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { AgentIsland } = await import("@app/features/graph/client/agent-island");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const entries = [
    { ...job(1, "topic", "completed"), result: "Topic created" },
    { ...job(2, "risk", "failed"), error: "Model unavailable", parent: 1, model: "actual-model" },
    job(3, "action", "running"),
  ];
  const retries: unknown[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      retries.push([url, JSON.parse(String(init.body))]);
      return Response.json({ ok: true });
    }
    return Response.json({
      graphId: 1,
      now: 5000,
      entries: entries.map((row) => (row.id === 2 ? { ...row, state: "queued" } : row)),
    });
  }) as typeof fetch;
  client.setQueryData(["agent-board", 2, 1], { graphId: 1, now: 4000, entries });
  client.setQueryData(["agent-board", 8, 0], { graphId: 0, now: 4000, entries: [] });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const render = (occurrenceId: number, graphId: number) =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <AgentIsland
            occurrenceId={occurrenceId}
            graphId={graphId}
            captions={[]}
            live={false}
            showLine={() => {}}
          />
        </QueryClientProvider>,
      ),
    );
  try {
    await render(2, 1);
    expect(box.textContent).toContain("1 working");
    const agent = createAgent();
    const press = async (ref: string) =>
      act(async () => {
        const result = await agent.act({ steps: [{ ref, action: "press" }] });
        expect(result.ok, result.error?.message).toBe(true);
      });
    const trigger = box.querySelector("button")!;
    trigger.focus();
    await act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await press("Risk: Network access, failed");
    expect(document.body.textContent).toContain("Model unavailable");
    expect(document.body.textContent).toContain("actual-model");
    expect(document.body.textContent).toContain("Retry Risk");
    expect(document.body.textContent).toContain("Sam: Use private networking.");
    await press("Retry Risk");
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(retries).toEqual([["/api/agent-board?occurrence=2", { id: 2 }]]);
    expect(document.body.textContent).not.toContain("Retry Risk");
    await press("Topic: Network access, completed");
    expect(document.body.textContent).toContain("Topic created");
    await press("Back to board");
    expect(document.body.textContent).toContain("Theme candidates");
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement?.id).toBe(trigger.id);
    await render(8, 0);
    expect(document.body.textContent).not.toContain("Network access");
    expect(box.textContent).not.toContain("failed");
  } finally {
    await act(() => root.unmount());
    client.clear();
    globalThis.AbortController = controller;
    globalThis.fetch = realFetch;
    leave();
  }
});
