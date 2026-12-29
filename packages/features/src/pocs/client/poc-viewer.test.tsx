import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("open a queued prototype, follow its brief and only show a tested preview", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { PocGallery } = await import("@app/features/pocs/client/poc-gallery");
  const { PocViewer } = await import("@app/features/pocs/client/poc-viewer");
  const { closePoc } = await import("@app/features/pocs/client/viewer-store");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const brief = {
    title: "Shopping basket",
    audience: "Shoppers",
    does: ["Add an item"],
    mainScreen: "Show a running total",
    look: "Simple",
    assumptions: [],
  };
  const version = { id: 9, version: 1, state: "ready", pins: [], brief };
  const item = { id: 42, title: "Cart", occurrenceId: 1, ideas: [], createdAt: 1 };
  const update = (state: string, versions: (typeof version)[], progress: object | null = null) =>
    client.setQueryData(["pocs", "all"], {
      pocs: [
        { ...item, state, versions, progress },
        { ...item, id: 43, title: "Other", state: "ready", versions: [{ ...version, id: 10 }] },
      ],
    });
  update("queued", []);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <PocGallery openMeeting={(id) => <a href={`/meetings/${id}`} />} />
          <PocViewer recording={[]} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      const result = await createAgent().act({ steps: [{ ref: "Open Cart", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    const dialog = document.querySelector('[role="dialog"]')!;
    const button = (name: string) =>
      dialog.querySelector<HTMLButtonElement>(`header button[aria-label="${name}"]`)!;
    expect(dialog.textContent).toContain("The brief will appear");
    expect(button("Brief").getAttribute("aria-pressed")).toBe("true");
    expect(button("Close").disabled).toBe(false);
    for (const name of [
      "Present",
      "Change it",
      "Versions",
      "Behind this",
      "Who asked for this?",
      "Compare",
      "Download it as one file",
      "Restart",
    ]) {
      expect(button(name).disabled, name).toBe(true);
    }
    await act(async () => {
      update("failed", []);
      await Bun.sleep(20);
    });
    expect(dialog.querySelector("aside")).toBeNull();
    expect(dialog.textContent).toContain("Try again");
    await act(async () => {
      update("building", [], { doing: "Building", written: 12, brief });
      await Bun.sleep(20);
    });
    expect(dialog.querySelector("aside")?.textContent).toContain(brief.mainScreen);
    expect(dialog.querySelector("iframe")).toBeNull();
    await act(async () => {
      update("testing", [{ ...version, state: "testing" }]);
      await Bun.sleep(20);
    });
    expect(dialog.querySelector("aside")?.textContent).toContain(brief.title);
    expect(dialog.querySelector("iframe")).toBeNull();
    await act(async () => {
      update("ready", [version]);
      await Bun.sleep(20);
    });
    expect(dialog.querySelector("iframe")?.getAttribute("src")).toBe("/api/pocs/view?version=9");
    expect(button("Present").disabled).toBe(false);
    expect(button("Change it").disabled).toBe(false);
    await act(async () => {
      update("building", [version], {
        doing: "Updating",
        written: 1,
        brief: { ...brief, title: "New basket" },
      });
      await Bun.sleep(20);
    });
    expect(dialog.querySelector("aside")?.textContent).toContain("New basket");
    expect(button("Change it").disabled).toBe(true);
    expect(dialog.querySelector("iframe")?.getAttribute("src")).toBe("/api/pocs/view?version=9");
    await act(async () => {
      update("ready", [{ ...version, id: 11, version: 2 }, version]);
      await Bun.sleep(20);
    });
    expect(dialog.querySelector("iframe")?.getAttribute("src")).toBe("/api/pocs/view?version=11");
    expect(button("Change it").disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
    closePoc();
    client.clear();
    globalThis.AbortController = controller;
    leave();
  }
});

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
