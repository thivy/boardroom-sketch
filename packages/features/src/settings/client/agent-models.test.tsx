import { expect, test } from "bun:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { enterBrowser } from "../../shared/client/test-browser";

test("the agent picker exposes all roles and filters by job without saving a draft", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { AgentModels } = await import("./agent-models");
  const client = new QueryClient();
  const account = "example.invalid/demo";
  client.setQueryData(["accounts"], {
    current: { host: "example.invalid", login: "demo" },
    accounts: [],
  });
  client.setQueryData(["agent-models", account, 7], {
    account,
    profile: { revision: 1, workspace: "a", overrides: {} },
    options: [
      { id: "a", vision: false },
      { id: "b", vision: true },
    ],
    recommended: {},
    recent: [],
  });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <AgentModels occurrenceId={7} />
        </QueryClientProvider>,
      ),
    );
    expect(box.querySelectorAll('[role="combobox"]')).toHaveLength(14);
    expect(box.textContent).toContain("a cannot read photos");
    const agent = createAgent();
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: "Keep Read Post-its on Recommended", action: "press" },
          { ref: "Find an agent", action: "setValue", args: ["themes"] },
        ],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.querySelectorAll('[role="combobox"]')).toHaveLength(2);
    expect(box.querySelector('[aria-label="Find themes model"]')).not.toBeNull();
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: "Review changes", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.textContent).toContain("Save changes");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(client.getQueryData(["agent-models", account, 7])).toMatchObject({
      profile: { overrides: {} },
    });
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});
