import { expect, test } from "bun:test";
import type { NotePin, VisualNote } from "@app/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "../../shared/client/test-browser";

test("a selected pin opens an editable brief; a missing interaction asks before building", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { NotePrototypes } = await import("./note-prototypes");
  const agent = createAgent();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const pin: NotePin = {
    id: "control",
    photoId: "photo",
    text: "Tap Continue",
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    votes: 0,
    origin: "human",
    state: "open",
    next: [],
  };
  const note: VisualNote = {
    id: "checkout",
    revision: 1,
    title: "Sketch",
    createdAt: 1,
    date: "2026-01-01",
    category: "Sketch",
    tags: [],
    folderIds: [],
    confidential: false,
    photos: [],
    pins: [pin, { ...pin, id: "payment", text: "Payment" }],
    links: [],
    insights: [],
    cards: [],
    agenda: [],
    reviewing: null,
    retired: [],
  };
  client.setQueryData(["pocs", "all"], { pocs: [] });
  client.setQueryData(["pocs", "notes", note.id], {
    automatic: false,
    dismissed: [],
    comparisons: [],
  });
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <NotePrototypes note={note} pin={pin} save={async () => {}} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: "Try in prototype", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(document.body.textContent).toContain("What should happen after");
    const build = () =>
      [...document.querySelectorAll("button")].find(
        (button) => button.textContent === "Build a prototype",
      );
    expect(build()?.disabled).toBe(true);
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Payment", action: "setChecked", args: [true] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(document.querySelector("textarea")?.value).toContain("Tap Continue → Payment");
    expect(build()?.disabled).toBe(false);
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});
