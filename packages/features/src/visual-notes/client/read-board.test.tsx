import { expect, spyOn, test } from "bun:test";
import type { NoteChanges, NotePin, VisualNote } from "@app/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("review local crops and masks before consent, save successes and retry only the failed image", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { ReadBoard } = await import("@app/features/visual-notes/client/read-board");
  const agent = createAgent();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["accounts"], { current: { host: "github.com", login: "lee" } });
  const photos = ["a", "b", "c"].map((id) => ({
    id,
    caption: `secret-${id}.jpg`,
    width: 100,
    height: 80,
    warnings: [],
  }));
  const pin: NotePin = {
    id: "human",
    photoId: "a",
    text: "Confirmed",
    origin: "human",
    state: "parked",
    x: 0.25,
    y: 0.25,
    w: 0.5,
    h: 0.5,
    next: [],
    votes: 3,
  };
  let note: VisualNote = {
    id: "wall",
    title: "Private",
    date: "2026-02-01",
    category: "Sketch",
    revision: 1,
    createdAt: 1,
    confidential: false,
    tags: [],
    cards: [],
    retired: [],
    photos,
    pins: [pin],
    links: [],
    insights: [],
  };
  const posts: {
    id: string;
    photoId: string;
    revision: number;
    account: string;
    approved: boolean;
    jpegBase64?: string;
  }[] = [];
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async (_, init) => {
    if (!init?.body) return Response.json({ current: { host: "github.com", login: "lee" } });
    const body = JSON.parse(String(init.body));
    posts.push(body);
    if (body.photoId === "b" && posts.length === 2)
      return Response.json({ error: "Try again" }, { status: 502 });
    return Response.json({
      pins: [{ ...pin, id: body.photoId, photoId: body.photoId, origin: "model" }],
      marks: [],
      insights: [],
    });
  });
  Object.defineProperties(HTMLImageElement.prototype, {
    naturalWidth: { value: 100 },
    naturalHeight: { value: 80 },
    decode: { value: async () => {} },
  });
  const draws: number[][] = [];
  const masks: number[][] = [];
  Object.assign(HTMLCanvasElement.prototype, {
    getContext: () => ({
      drawImage: (_: unknown, ...args: number[]) => draws.push(args),
      fillRect: (...args: number[]) => masks.push(args),
    }),
    toDataURL: () => `data:image/jpeg;base64,preview${draws.length}`,
  });
  const render = () =>
    root.render(
      <QueryClientProvider client={client}>
        <ReadBoard
          note={note}
          photo={photos[0]}
          pin={pin}
          save={async (changes: NoteChanges) => {
            note = { ...note, ...changes, revision: note.revision + 1 };
            render();
          }}
        />
      </QueryClientProvider>,
    );
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === label);
  const click = async (el: HTMLElement | undefined) => {
    expect(el).toBeDefined();
    await act(() => el!.click());
    await act(async () => {
      await Bun.sleep(15);
    });
  };
  try {
    await act(render);
    expect(fetch).not.toHaveBeenCalled();
    await click(button("Choose regions and mask"));
    expect(document.body.textContent).toContain("github.com/lee");
    expect(draws).toContainEqual([-25, -20]);
    await click(button("Mask area"));
    expect(masks).toEqual([[0, 0, 13, 10]]);
    const masked = document.querySelector("img")?.src.split(",")[1];
    await click(
      [...document.querySelectorAll("label")].find((el) =>
        el.textContent?.includes("secret-b.jpg"),
      ),
    );
    expect(document.querySelectorAll("img")).toHaveLength(2);
    expect(posts).toHaveLength(0);
    expect(agent.snapshot().map((entry) => entry.label)).toContain("Send 2 previews");
    expect((await agent.act({ steps: [{ ref: "Send 2 previews", action: "press" }] })).ok).toBe(
      false,
    );
    expect(posts).toHaveLength(0);
    await click(button("Send 2 previews"));
    expect(posts.map((p) => p.photoId)).toEqual(["a", "b"]);
    expect(posts[0]).toMatchObject({
      approved: true,
      account: "github.com/lee",
      jpegBase64: masked,
      area: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
    });
    expect(JSON.stringify(posts)).not.toContain("secret");
    expect(note.pins.map((p) => p.id)).toEqual(["human", "a"]);
    await click(button("Retry Photo 2"));
    expect(posts.map((p) => p.photoId)).toEqual(["a", "b", "b"]);
    expect(posts[2].revision).toBe(2);
    expect(note.pins.map((p) => p.id)).toEqual(["human", "a", "b"]);
    await click(button("Done"));
    await click(button("Analyse again"));
    expect(posts[3]).toEqual({
      approved: true,
      id: "wall",
      photoId: "a",
      revision: 3,
      account: "github.com/lee",
    });
    note = { ...note, confidential: true };
    await act(render);
    expect(button("Analyse again")).toBeUndefined();
    expect(button("Choose regions and mask")).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    client.clear();
    fetch.mockRestore();
    leave();
  }
});
