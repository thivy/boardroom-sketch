import { expect, test } from "bun:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("the idea panel keeps evidence and edits separate from an explicit build", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { MeetingPocs } = await import("@app/features/pocs/client/poc-gallery");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const fetch = globalThis.fetch;
  const writes: unknown[] = [];
  const idea = {
    rootId: "r1",
    roots: ["r1"],
    revision: "first",
    why: "Try the interaction.",
    snapshot: {
      title: "Compare products",
      notes: "",
      requirements: [],
      open: ["Which devices?"],
      conflicts: [],
    },
    quotes: [{ sessionId: 1, captionId: "c1", quote: "Compare these", speaker: "Sam" }],
    changes: [],
  };
  const data = { pocs: [], ideas: [idea], capturing: true };
  client.setQueryData(["pocs", 42], data);
  globalThis.fetch = Object.assign(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (!init?.body) return Response.json(data);
    writes.push(JSON.parse(String(init.body)));
    return Response.json({ id: 8 });
  }, fetch);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <MeetingPocs occurrenceId={42} recording onClose={() => {}} />
        </QueryClientProvider>,
      ),
    );
    const agent = createAgent();
    async function press(ref: string) {
      await act(async () => {
        const response = await agent.act({ steps: [{ ref, action: "press" }] });
        expect(response.ok, response.error?.message).toBe(true);
      });
    }
    expect(box.textContent).toContain("Ideas · 1");
    expect(box.textContent).toContain("Prototypes · 0");
    expect(box.textContent).toContain("Which devices?");
    await press("Show evidence");
    expect(box.textContent).toContain("Compare these");
    await press("Edit");
    await act(async () => {
      const response = await agent.act({
        steps: [{ ref: "Idea notes", action: "setValue", args: ["Mobile only"] }],
      });
      expect(response.ok, response.error?.message).toBe(true);
    });
    await press("Save idea");
    expect(writes).toEqual([
      {
        occurrenceId: 42,
        rootId: "r1",
        revision: "first",
        action: "editIdea",
        title: "Compare products",
        notes: "Mobile only",
      },
    ]);
    await press("Build prototype");
    expect(writes[1]).toEqual({ occurrenceId: 42, rootId: "r1", revision: "first" });
    expect(box.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toContain(
      "Prototypes",
    );
  } finally {
    globalThis.fetch = fetch;
    await act(async () => root.unmount());
    client.clear();
    leave();
  }
});
