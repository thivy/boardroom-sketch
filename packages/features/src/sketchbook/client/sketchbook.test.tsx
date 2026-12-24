import { expect, test } from "bun:test";
import type { SketchPage } from "@app/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "../../shared/client/test-browser";

function page(id: number, kind: "meeting" | "thought", live = false): SketchPage {
  return {
    occurrence: {
      id,
      meetingId: `${kind}:${id}`,
      kind,
      title: `Example ${id}`,
      startedAt: 1000,
      endedAt: live ? null : 60000,
      captionCount: 1,
      confidential: false,
      sessions: [],
      speakers: [],
    },
    hasGraph: false,
    headline: { ink: 0, pencil: 0 },
    outcomes: { agreed: 0, open: 0, contested: 0, dropped: 0 },
    strokes: [],
    topics: [],
    decisions: [],
    pocs: 0,
    inSeries: 1,
    summary: "A saved summary",
  };
}

test("filter and layout changes preserve meeting links and keep live sessions reachable", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { SessionLibrary } = await import("./sketchbook");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(
    ["library"],
    [page(1, "meeting", true), page(2, "meeting"), page(3, "thought")],
  );
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const agent = createAgent();
  const links = () => [...box.querySelectorAll("a")].map((link) => link.pathname);
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <SessionLibrary
            folders={<a href="/workspaces/7">Launch</a>}
            openMeeting={(id) => <a href={`/meetings/${id}`} />}
          />
        </QueryClientProvider>,
      ),
    );
    expect(links()).toEqual(["/meetings/1", "/workspaces/7", "/meetings/2", "/meetings/3"]);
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
    expect(links()).toEqual(["/meetings/1", "/workspaces/7", "/meetings/3"]);
    expect(box.textContent).not.toContain("A saved summary");
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});

test("folder views scope both live and saved sessions and remove only the chosen membership", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { SessionLibrary } = await import("./sketchbook");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(
    ["library"],
    [page(1, "meeting", true), page(2, "meeting"), page(3, "thought"), page(4, "thought")],
  );
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const agent = createAgent();
  const removed: number[] = [];
  const links = () => [...box.querySelectorAll("a")].map((link) => link.pathname);
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <SessionLibrary
            folder={{ ids: [2, 3], onRemove: (id) => removed.push(id) }}
            openMeeting={(id) => <a href={`/meetings/${id}`} />}
          />
        </QueryClientProvider>,
      ),
    );
    expect(links()).toEqual(["/meetings/2", "/meetings/3"]);
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: "Session type", action: "setValue", args: ["Thoughts"] },
          { ref: "Remove Example 3 from this folder", action: "press" },
        ],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(links()).toEqual(["/meetings/3"]);
    expect(removed).toEqual([3]);
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});
