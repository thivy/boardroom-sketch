import { expect, mock, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

class Recognizer {
  static active: Recognizer;
  onstart!: () => void;
  onend!: () => void;
  onerror!: (event: { error: string }) => void;
  onresult!: (event: {
    resultIndex: number;
    results: { 0: { transcript: string }; isFinal: boolean }[];
  }) => void;
  start() {
    Recognizer.active = this;
  }
  abort = mock(() => {});
  stop = mock(() => {});
}

const recording = {
  kind: "thought",
  state: "recording",
  meetingId: "thought:demo",
  title: "Test",
  unsaved: 0,
  session: {
    id: 7,
    occurrenceId: 4,
    meetingId: "thought:demo",
    startedAt: 1,
    endedAt: null,
    endReason: null,
    captionCount: 0,
  },
} as const;

test("the workspace plus menu offers all capture actions and opens a new thought", async () => {
  const leave = enterBrowser();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { EmptyItem, WorkspaceCapture } = await import("@app/features/captions/client/empty-item");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const client = new QueryClient();
  const open = mock((_id: number) => {});
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async () => Response.json(recording));
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <WorkspaceCapture
            open={open}
            record={<a href="/record" />}
            sample={<a href="/sample" />}
          />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      const result = await createAgent().act({
        steps: [{ ref: "Add to workspace", action: "press" }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    const actions = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(actions.map((item) => item.textContent?.trim())).toEqual([
      "New item",
      "Import transcript",
      "Record a meeting",
      "Think aloud",
      "Watch a sample",
    ]);
    expect(actions[2].getAttribute("href")).toBe("/record");
    expect(actions[4].getAttribute("href")).toBe("/sample");
    const icons = new Map(
      actions.map((item) => [item.textContent.trim(), item.querySelector("svg")?.innerHTML]),
    );
    await act(async () => actions[3].click());
    expect(open).toHaveBeenCalledWith(recording.session.occurrenceId);
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <EmptyItem id={2} record={<a href="/record" />} />
        </QueryClientProvider>,
      ),
    );
    const controls = [
      ...document.querySelectorAll('[aria-label="Start a workspace item"] :is(a,button)'),
    ];
    expect(controls).toHaveLength(3);
    for (const control of controls) {
      const glyph = control.querySelector('svg[aria-hidden="true"]');
      expect(glyph).not.toBeNull();
      expect(glyph?.innerHTML).toBe(icons.get(control.textContent.trim()));
    }
  } finally {
    fetch.mockRestore();
    await act(() => root.unmount());
    client.clear();
    globalThis.AbortController = controller;
    leave();
  }
});

test("dictation shows interim speech, saves finals once and rejects callbacks after pause", async () => {
  const leave = enterBrowser();
  Object.assign(window, { webkitSpeechRecognition: Recognizer });
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { ThoughtComposer } = await import("@app/features/captions/client/thought-composer");
  const { stopSpeech } = await import("@app/features/captions/client/dictation-store");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const client = new QueryClient();
  const agent = createAgent();
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async () => Response.json(recording));
  const show = (state: "paused" | "recording") =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <ThoughtComposer recording={{ ...recording, state }} />
        </QueryClientProvider>,
      ),
    );
  const mic = () => box.querySelector<HTMLButtonElement>('button[type="button"]')!;
  const phrase = (transcript: string, isFinal = true) => ({ 0: { transcript }, isFinal });
  try {
    await show("recording");
    expect(agent.snapshot().map((entry) => entry.label)).toContain("Start microphone");
    expect((await agent.act({ steps: [{ ref: "Start microphone", action: "press" }] })).ok).toBe(
      false,
    );
    await act(() => mic().click());
    const input = Recognizer.active;
    expect(box.textContent).not.toContain("Listening");
    await act(async () => {
      input.onstart();
      input.onresult({ resultIndex: 0, results: [phrase("Monday", false)] });
    });
    expect(box.textContent).toContain("Listening");
    expect(box.textContent).toContain("Monday");
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => {
      const first = phrase("Monday morning");
      input.onresult({ resultIndex: 0, results: [first] });
      input.onresult({ resultIndex: 0, results: [first, phrase("Invite the team")] });
      const done = stopSpeech();
      input.onresult({
        resultIndex: 2,
        results: [first, phrase("Invite the team"), phrase("At ten")],
      });
      input.onend();
      await done;
    });
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual(
      ["Monday morning", "Invite the team", "At ten"].map((text) => ({
        text,
        meetingId: "thought:demo",
        sessionId: 7,
      })),
    );
    await act(() => mic().click());
    const restarted = Recognizer.active;
    await act(() => restarted.onstart());
    await show("paused");
    expect(restarted.abort).toHaveBeenCalledTimes(1);
    restarted.onresult({ resultIndex: 0, results: [phrase("Private")] });
    await stopSpeech();
    expect(fetch).toHaveBeenCalledTimes(3);
    await show("recording");
    await act(() => mic().click());
    await act(() => Recognizer.active.onerror({ error: "not-allowed" }));
    expect(box.querySelector('[role="alert"]')?.textContent).toContain("Allow microphone access");
    expect(mic().textContent).toBe("Start microphone");
    fetch.mockResolvedValueOnce(Response.json({ error: "Could not save" }, { status: 502 }));
    await act(() => mic().click());
    await act(async () => {
      const retry = Recognizer.active;
      retry.onstart();
      retry.onresult({ resultIndex: 0, results: [phrase("Keep this draft")] });
      const done = stopSpeech();
      retry.onend();
      expect(await done).toBe(false);
    });
    expect(box.querySelector("textarea")?.value).toBe("Keep this draft");
    expect(box.querySelector('[role="alert"]')?.textContent).toContain("Could not save");
  } finally {
    await act(() => root.unmount());
    client.clear();
    fetch.mockRestore();
    leave();
  }
});
