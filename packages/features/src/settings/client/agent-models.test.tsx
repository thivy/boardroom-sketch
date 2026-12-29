import { expect, test } from "bun:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test.each([undefined, 7])(
  "decision choices are scoped to supported roles (item %s)",
  async (occurrenceId) => {
    const leave = enterBrowser();
    const controller = globalThis.AbortController;
    globalThis.AbortController = window.AbortController;
    const { createRoot } = await import("react-dom/client");
    const { createAgent } = await import("@ui-sdk/react/agent");
    const { AgentModels } = await import("@app/features/settings/client/agent-models");
    const client = new QueryClient();
    const current = { host: "example.invalid", login: "demo" };
    client.setQueryData(["accounts"], { current, accounts: [] });
    client.setQueryData(["agent-models", "example.invalid/demo", occurrenceId], {
      profile: { revision: 0, workspace: "chat", overrides: {} },
      options: [
        { id: "d1", name: "Decision One", decision: { isDefault: true }, vision: false },
        { id: "d2", name: "Decision Two", decision: { isDefault: false }, vision: false },
        { id: "chat", name: "Chat model", vision: true, efforts: ["low", "high"] },
      ],
      recent: [],
    });
    const box = document.body.appendChild(document.createElement("div"));
    const root = createRoot(box);
    try {
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <AgentModels occurrenceId={occurrenceId} />
          </QueryClientProvider>,
        ),
      );
      for (const picker of box.querySelectorAll<HTMLButtonElement>('[role="combobox"]')) {
        const name = picker.getAttribute("aria-label");
        const eligible = ["Triage model", "Compare topics model", "Assess idea model"].includes(
          name ?? "",
        );
        expect(picker.textContent?.includes("Decision One")).toBe(eligible);
        if (!eligible && name !== "Default model" && name !== "Extract model") continue;
        await act(async () => picker.click());
        const labels = Array.from(
          document.querySelectorAll('[role="option"]'),
          (node) => node.textContent,
        );
        expect(labels.includes("Decision Two")).toBe(eligible);
        await act(async () => picker.click());
      }
      expect(box.textContent).toContain("Final assessment: Chat model");
      const agent = createAgent();
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: "Triage model", action: "setValue", args: ["Decision Two"] }],
        });
        expect(result.ok, result.error?.message).toBe(true);
      });
      expect(box.querySelector('[aria-label="Triage model"]')?.textContent).toContain(
        "Decision Two",
      );
      expect(box.querySelector('[aria-label="Triage reasoning effort"]')).toBeNull();
      await act(async () => {
        const result = await agent.act({ steps: [{ ref: "Review changes", action: "press" }] });
        expect(result.ok, result.error?.message).toBe(true);
      });
      expect(box.textContent).toContain("Decision Two · Chat fallback: Chat model");
    } finally {
      await act(async () => root.unmount());
      client.clear();
      globalThis.AbortController = controller;
      leave();
    }
  },
);

test.each(["Save changes", "Review changes"])(
  "the agent picker supports %s from the editor",
  async (action) => {
    const leave = enterBrowser();
    const realFetch = globalThis.fetch;
    const controller = globalThis.AbortController;
    globalThis.AbortController = window.AbortController;
    const { createRoot } = await import("react-dom/client");
    const { createAgent } = await import("@ui-sdk/react/agent");
    const { AgentModels } = await import("@app/features/settings/client/agent-models");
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
        {
          id: "b",
          name: "Model B",
          vision: true,
          multiplier: 2,
          efforts: ["low", "high"],
          defaultEffort: "low",
        },
      ],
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
      const picker = box.querySelector<HTMLButtonElement>('[aria-label="Default model"]')!;
      await act(async () => picker.click());
      expect(
        Array.from(document.querySelectorAll('[role="option"]'), (option) => option.textContent),
      ).toEqual(["Default", "a", "Model B"]);
      await act(async () => picker.click());
      await act(async () =>
        box.querySelector<HTMLButtonElement>('[aria-label="Read Post-its model"]')!.click(),
      );
      await act(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
          .findLast((item) => item.textContent === "Model B")!
          .click(),
      );
      expect(box.querySelector('[aria-label="Default reasoning effort"]')).toBeNull();
      const levels = box.querySelectorAll<HTMLElement>(
        '[role="radiogroup"][aria-label="Read Post-its reasoning effort"] [role="radio"]',
      );
      expect(Array.from(levels, (item) => item.textContent)).toEqual(["Low", "High"]);
      expect(levels[0].getAttribute("aria-checked")).toBe("true");
      await act(() => levels[1].click());
      expect(levels[1].getAttribute("aria-checked")).toBe("true");
      await act(() =>
        box
          .querySelector<HTMLButtonElement>('[aria-label="Reset Read Post-its reasoning effort"]')!
          .click(),
      );
      expect(levels[0].getAttribute("aria-checked")).toBe("true");
      await act(() => levels[1].click());
      const agent = createAgent();
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: "Find an agent", action: "setValue", args: ["themes"] }],
        });
        expect(result.ok, result.error?.message).toBe(true);
      });
      expect(box.querySelectorAll('[role="combobox"]')).toHaveLength(2);
      expect(box.querySelector('[aria-label="Find themes model"]')).not.toBeNull();
      const writes: unknown[] = [];
      globalThis.fetch = Object.assign(async (_url: RequestInfo | URL, init?: RequestInit) => {
        writes.push([init?.method, JSON.parse(String(init?.body))]);
        return Response.json({
          ...client.getQueryData<object>(["agent-models", account, 7]),
          profile: {
            revision: 2,
            workspace: "a",
            overrides: { readPostIts: "b" },
            efforts: { readPostIts: "high" },
          },
        });
      }, realFetch);
      await act(async () => {
        const result = await agent.act({ steps: [{ ref: action, action: "press" }] });
        expect(result.ok, result.error?.message).toBe(true);
      });
      if (action === "Save changes") {
        expect(writes).toEqual([
          [
            "PUT",
            {
              profile: {
                revision: 1,
                workspace: "a",
                overrides: { readPostIts: "b" },
                efforts: { readPostIts: "high" },
              },
            },
          ],
        ]);
        expect(box.textContent).not.toContain("Keep editing");
        expect(client.getQueryData(["agent-models", account, 7])).toMatchObject({
          profile: { revision: 2 },
        });
        return;
      }
      expect(box.textContent).toContain("Save changes");
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(client.getQueryData(["agent-models", account, 7])).toMatchObject({
        profile: { overrides: {} },
      });
      expect(client.getMutationCache().getAll()).toHaveLength(0);
    } finally {
      globalThis.fetch = realFetch;
      await act(() => root.unmount());
      client.clear();
      globalThis.AbortController = controller;
      leave();
    }
  },
);
