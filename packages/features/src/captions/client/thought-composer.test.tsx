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
  track?: { readyState: string };
  start(track?: MediaStreamTrack) {
    this.track = track;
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

test("selecting and switching inputs hands recognition the exact track and drains the old phrase", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { ThoughtComposer } = await import("@app/features/captions/client/thought-composer");
  const client = new QueryClient();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const first = { readyState: "live", stop: mock(() => {}) };
  const next = {
    readyState: "live",
    stop: mock(() => {}),
    onended: undefined as (() => void) | undefined,
  };
  const tracks = [first, next];
  const getUserMedia = mock(async (_constraints: MediaStreamConstraints) => {
    const track = tracks.shift()!;
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  });
  const mediaDevices = Object.assign(new window.EventTarget(), {
    enumerateDevices: async () => [
      { kind: "audioinput", deviceId: "one", label: "Headset" },
      { kind: "audioinput", deviceId: "two", label: "Desk mic" },
      { kind: "videoinput", deviceId: "three", label: "Camera" },
    ],
    getUserMedia,
  });
  Object.defineProperties(window.navigator, {
    mediaDevices: { value: mediaDevices },
    userAgent: { value: "Chrome/140.0" },
  });
  Object.assign(window, { SpeechRecognition: Recognizer });
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async () => Response.json(recording));
  const picker = () => box.querySelector<HTMLElement>('[aria-label="Microphone input"]')!;
  const select = async (name: string) => {
    await act(async () => picker().click());
    const items = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(items.some((item) => item.textContent === "Camera")).toBe(false);
    await act(async () => items.findLast((item) => item.textContent === name)!.click());
  };
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <ThoughtComposer recording={recording} />
        </QueryClientProvider>,
      ),
    );
    expect(
      createAgent()
        .snapshot()
        .map((entry) => entry.label),
    ).toContain("Microphone input");
    await select("Headset");
    expect(getUserMedia).not.toHaveBeenCalled();
    await act(async () => box.querySelector<HTMLButtonElement>('button[type="button"]')!.click());
    const old = Recognizer.active;
    expect(old.track).toBe(first);
    await act(async () => old.onstart());
    await select("Desk mic");
    expect(old.stop).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    const phrase = {
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: "Final phrase" } }],
    };
    await act(async () => {
      old.onresult(phrase);
      old.onend();
    });
    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls).toEqual([
      [{ audio: { deviceId: { exact: "one" } } }],
      [{ audio: { deviceId: { exact: "two" } } }],
    ]);
    expect(Recognizer.active.track).toBe(next);
    await act(async () => {
      old.onresult({ ...phrase, resultIndex: 1, results: [...phrase.results, ...phrase.results] });
      Recognizer.active.onstart();
      next.onended?.();
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).text).toBe("Final phrase");
    expect(box.textContent).toContain("disconnected");
    expect(next.stop).toHaveBeenCalledTimes(1);
  } finally {
    fetch.mockRestore();
    await act(async () => root.unmount());
    client.clear();
    globalThis.AbortController = controller;
    leave();
  }
});

test("a pending native input switch cannot restart dictation after leaving the thought", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { ThoughtComposer } = await import("@app/features/captions/client/thought-composer");
  const { switchMicrophone, startSpeech, stopSpeech } =
    await import("@app/features/captions/client/dictation-store");
  const client = new QueryClient();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const stop = mock(() => {});
  const abort = mock(() => {});
  const start = mock((_send: (event: { type: "ready"; text: string }) => void, _id?: string) => ({
    stop,
    abort,
  }));
  Object.assign(window, {
    boardroomSketch: {
      dictation: {
        start,
        microphones: async () => [{ id: "usb", label: "Headset" }],
      },
    },
  });
  const callbacks = { save: async () => {}, recover: () => {} };
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <ThoughtComposer recording={recording} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      startSpeech("usb", callbacks);
      start.mock.calls[0][0]({ type: "ready", text: "en-US" });
      void switchMicrophone("", callbacks);
    });
    expect(start.mock.calls[0][1]).toBe("usb");
    expect(stop).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    await stopSpeech();
    expect(abort).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
  } finally {
    client.clear();
    leave();
  }
});

test("cancel while waiting for the chosen browser microphone releases a late stream", async () => {
  const leave = enterBrowser();
  const { listen } = await import("@app/features/captions/client/speech");
  const grant = Promise.withResolvers<{ getTracks(): { stop(): void }[] }>();
  const stop = mock(() => {});
  const previous = Recognizer.active;
  Object.assign(window, { SpeechRecognition: Recognizer });
  Object.defineProperties(window.navigator, {
    mediaDevices: {
      value: { enumerateDevices: async () => [], getUserMedia: () => grant.promise },
    },
    userAgent: { value: "Chrome/140.0" },
  });
  try {
    const receive = mock(() => {});
    listen(receive, "usb").abort();
    grant.resolve({ getTracks: () => [{ stop }] });
    await grant.promise;
    expect(stop).toHaveBeenCalledTimes(1);
    expect(Recognizer.active).toBe(previous);
    expect(receive).not.toHaveBeenCalled();
  } finally {
    leave();
  }
});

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
