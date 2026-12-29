import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test } from "bun:test";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("activity lists only active roles with counts and closes when work ends", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { AgentIsland } = await import("@app/features/graph/client/agent-island");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const key = ["agent-board", 2, 1];
  client.setQueryData(key, {
    graphId: 1,
    active: { decision: 2, risk: 1 },
    pending: true,
    accepted: 8,
  });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const show = (collecting: boolean) =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <AgentIsland occurrenceId={2} graphId={1} live collecting={collecting} />
        </QueryClientProvider>,
      ),
    );
  try {
    await show(true);
    const agent = createAgent();
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Agent activity, 3 active", action: "press" }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(Array.from(document.querySelectorAll("li"), (row) => row.textContent)).toEqual([
      "Decision2",
      "Risk1",
    ]);
    expect(document.body.textContent).not.toContain("Agent Board");
    const trigger = box.querySelector('[aria-label="Agent activity, 3 active"]');
    await act(async () => {
      client.setQueryData(key, { graphId: 1, active: { risk: 1 }, pending: true, accepted: 8 });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(box.querySelector('[aria-label="Agent activity, 1 active"]')).toBe(trigger);
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("li")?.textContent).toBe("Risk1");
    await act(async () => {
      client.setQueryData(key, { graphId: 1, active: {}, pending: true, accepted: 9 });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(box.textContent).toContain("Collecting speech");
    expect(document.querySelector("li")).toBeNull();
    await show(false);
    expect(box.textContent).toContain("Agent activity · 0");
  } finally {
    await act(() => root.unmount());
    client.clear();
    globalThis.AbortController = controller;
    leave();
  }
});
