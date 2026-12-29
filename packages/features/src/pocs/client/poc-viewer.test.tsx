import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("the desktop viewer keeps its named actions below a separate draggable title bar", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  Object.assign(window, { boardroomSketch: {} });
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { PocViewer } = await import("@app/features/pocs/client/poc-viewer");
  const { openPoc, closePoc, viewerState } = await import("@app/features/pocs/client/viewer-store");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const brief = {
    title: "Mobile checkout",
    audience: "Shoppers",
    does: ["Edit quantities", "Remove items"],
    mainScreen: "A cart with a running total.",
    look: "Quiet colours",
    unchanged: "Keep the payment flow",
    assumptions: ["Prices include tax"],
  };
  client.setQueryData(["pocs", "all"], {
    pocs: [1, 2].map((id) => ({
      id,
      title: `Example ${id}`,
      state: "ready",
      occurrenceId: 1,
      ideas: id === 1 ? ["cart"] : [],
      versions: [
        {
          id,
          version: id === 1 ? 2 : 1,
          state: "ready",
          pins: [],
          createdAt: 2,
          brief: id === 1 ? brief : null,
        },
        ...(id === 1
          ? [
              {
                id: 3,
                version: 1,
                state: "ready",
                pins: [],
                createdAt: 1,
                brief: { ...brief, title: "Original checkout", assumptions: [] },
              },
            ]
          : []),
      ],
    })),
  });
  client.setQueryData(["pocs", 1], {
    pocs: [],
    ideas: [{ pocId: 1, revision: "cart-2", changes: ["Add quantities", "Edit the cart"] }],
  });
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <PocViewer recording={[]} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => openPoc(1));
    expect(document.querySelector(".window-titlebar + .workspace-pane header")).not.toBeNull();
    expect(document.querySelector("header [title]")).toBeNull();
    const agent = createAgent();
    expect(agent.snapshot().map((entry) => entry.label)).toEqual(
      expect.arrayContaining([
        "Present",
        "Brief",
        "Change it · Review changes (2)",
        "Versions",
        "Behind this",
        "Who asked for this?",
        "Compare",
        "Restart",
        "Close",
      ]),
    );
    expect(document.body.textContent).not.toContain("Add quantities");
    const change = document.querySelector<HTMLButtonElement>(
      'header button[aria-label^="Change it"]',
    )!;
    expect(change.textContent).toBe("2");
    await act(async () => change.click());
    const details = document.querySelector("aside")!;
    expect(details.textContent).toContain("Add quantities");
    expect(details.textContent).toContain("Edit the cart");
    expect(details.textContent).toContain("Build v3");
    expect(details.querySelector('[aria-label="What should change?"]')).not.toBeNull();
    await act(async () => {
      const versions = agent
        .snapshot()
        .find((item) => item.label === "Versions" && item.actions.includes("press"));
      const result = await agent.act({ steps: [{ ref: versions!.ref, action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(viewerState().panel).toBe("versions");
    expect(document.body.textContent).not.toContain("Build v3");
    const showBrief = () =>
      act(async () =>
        document.querySelector<HTMLButtonElement>('header button[aria-label="Brief"]')!.click(),
      );
    await showBrief();
    expect(viewerState().panel).toBe("brief");
    const panel = () => document.querySelector("aside")!.textContent;
    expect(panel()).toContain("Prototype brief · Version 2");
    for (const value of Object.values(brief).flat()) expect(panel()).toContain(value);
    await act(async () =>
      document.querySelector<HTMLButtonElement>('header button[aria-label="Versions"]')!.click(),
    );
    await act(async () =>
      document.querySelectorAll<HTMLButtonElement>("aside ol button")[1].click(),
    );
    await showBrief();
    expect(panel()).toContain("Prototype brief · Version 1");
    expect(panel()).toContain("Original checkout");
    expect(panel()).not.toContain("Prices include tax");
    await act(async () => openPoc(2));
    await showBrief();
    expect(panel()).toContain("No brief was saved for this version.");
    expect(document.querySelector('header button[aria-label="Change it"]')?.textContent).toBe("");
  } finally {
    await act(async () => root.unmount());
    closePoc();
    client.clear();
    globalThis.AbortController = controller;
    leave();
  }
});
