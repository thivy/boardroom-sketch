import { expect, spyOn, test } from "bun:test";
import type { SketchPage } from "@app/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

function page(id: number, kind: "meeting" | "thought", live = false): SketchPage {
  return {
    occurrence: {
      id,
      kind,
      title: `Example ${id}`,
      startedAt: 1000,
      endedAt: live ? null : 60000,
    },
    durationMs: 59000,
    captionCount: 1,
    speakerCount: 0,
    hasGraph: false,
    headline: { ink: 0, pencil: 0 },
    itemCount: 0,
    strokes: [],
    topics: [],
    decisions: [],
    pocs: 0,
    inSeries: 1,
    summary: "A saved summary",
  };
}

test("Workspace keeps view links separate from capture controls, including outside the library", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { Workspace } = await import("@app/features/sketchbook/client/workspace");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  let started = false;
  try {
    await act(() =>
      root.render(
        <Workspace
          library={<a href="/" />}
          actions={<a href="/actions" aria-current="page" />}
          prototypes={<a href="/ideas" />}
          agentModels={<a href="/agent-models" />}
          record={<a href="/record" />}
          sample={<a href="/sample" />}
          opening={false}
          onThink={() => {
            started = true;
          }}
        >
          <h2>Open actions</h2>
        </Workspace>,
      ),
    );
    const links = box.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Workspace views"] a');
    expect([...links].map((link) => [link.textContent, link.pathname])).toEqual([
      ["Library", "/"],
      ["My actions", "/actions"],
      ["Prototypes", "/ideas"],
      ["Agent models", "/agent-models"],
    ]);
    expect(box.querySelector('[aria-current="page"]')?.textContent).toBe("My actions");
    await act(async () => {
      const result = await createAgent().act({ steps: [{ ref: "Think aloud", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(started).toBe(true);
    expect(box.querySelector('[aria-label="Workspace settings"]')).toBeNull();
  } finally {
    await act(() => root.unmount());
    leave();
  }
});

test("a broken library card can refetch its source without remounting the adjacent card", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { SessionLibrary } = await import("@app/features/sketchbook/client/sketchbook");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const first = page(1, "meeting"),
    second = page(2, "thought");
  client.setQueryData(["library", "pages", "grid", "all"], {
    pageParams: [null],
    pages: [{ pages: [{ ...first, strokes: null }, second], total: 2, next: null }],
  });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box, { onCaughtError: () => {} });
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async () =>
    Response.json({ pages: [first, second], total: 2, next: null }),
  );
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <SessionLibrary openMeeting={(id) => <a href={`/meetings/${id}`} />} />
        </QueryClientProvider>,
      ),
    );
    const sibling = box.querySelector('a[href="/meetings/2"]');
    expect(sibling).not.toBeNull();
    await act(() =>
      box.querySelector<HTMLButtonElement>('[aria-label="Retry Workspace item"]')!.click(),
    );
    await act(async () => {
      await Bun.sleep(20);
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(box.querySelector('a[href="/meetings/1"]')).not.toBeNull();
    expect(box.querySelector('a[href="/meetings/2"]')).toBe(sibling);
  } finally {
    await act(() => root.unmount());
    log.mockRestore();
    fetch.mockRestore();
    client.clear();
    leave();
  }
});

test("filter and layout changes preserve meeting links and keep live sessions reachable", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { SessionLibrary } = await import("@app/features/sketchbook/client/sketchbook");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const live = page(1, "meeting", true);
  const thought = page(3, "thought");
  for (const layout of ["grid", "list"]) {
    for (const filter of ["all", "thought"]) {
      const pages = filter === "all" ? [live, page(2, "meeting"), thought] : [live, thought];
      client.setQueryData(["library", "pages", layout, filter], {
        pageParams: [null],
        pages: [{ pages, total: pages.length - 1, next: null }],
      });
    }
  }
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const agent = createAgent();
  const links = () => [...box.querySelectorAll("a")].map((link) => link.pathname);
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <SessionLibrary openMeeting={(id) => <a href={`/meetings/${id}`} />} />
        </QueryClientProvider>,
      ),
    );
    expect(links()).toEqual(["/meetings/1", "/meetings/2", "/meetings/3"]);
    expect(box.textContent).not.toContain("Visual notes");
    expect(box.textContent).toContain("A saved summary");
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: "Session type", action: "setValue", args: ["Thoughts"] },
          { ref: "Library layout", action: "setValue", args: ["List"] },
        ],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(links()).toEqual(["/meetings/1", "/meetings/3"]);
    expect(box.textContent).not.toContain("A saved summary");
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});
