import { expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { goToLine, returnToNotes } from "@app/features/shared/client/meeting-focus";
import { enterBrowser } from "@app/features/shared/client/test-browser";
import type { MeetingScreenProps } from "@app/features/meeting/client/meeting-screen";

test("Brief keeps a saved summary above arriving outcomes and shows speaker names on demand", async () => {
  const { box, show, occurrence, captions, close } = await setup();
  const saved = {
    occurrence: {
      ...occurrence,
      kind: "meeting" as const,
      endedAt: 1000,
      speakers: [{ key: "s", name: "Taylor", lines: 1 }],
    },
    recording: undefined,
    captions,
    summary: "Run a small pilot.",
  };
  try {
    await show(saved);
    expect(box.querySelector("article")?.textContent).toContain(saved.summary);
    await show({ ...saved, hasBrief: true, outcomes: "Invite testers" });
    const brief = box.querySelector("article")!;
    expect(brief.textContent).toMatch(/Run a small pilot\.Invite testers/);
    expect(brief.textContent).not.toContain("Taylor");
    const trigger = [...brief.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("1 speaker"),
    )!;
    await act(async () => trigger.click());
    expect(document.body.textContent).toContain("Taylor");
  } finally {
    await close();
  }
});

async function setup() {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  Object.defineProperty(window, "matchMedia", {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { MeetingScreen } = await import("@app/features/meeting/client/meeting-screen");
  const agent = createAgent();
  const client = new QueryClient();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const meetingId = "thought:test";
  const session = {
    id: 1,
    occurrenceId: 2,
    meetingId,
    startedAt: 1,
    endedAt: null,
    endReason: null,
    captionCount: 0,
  };
  const occurrence = {
    id: 2,
    meetingId,
    title: "Pilot",
    kind: "thought" as const,
    startedAt: 1,
    endedAt: null,
    captionCount: 0,
    speakers: [],
    sessions: [session],
  };
  const recording = {
    meetingId,
    title: "Pilot",
    kind: "thought" as const,
    state: "recording" as const,
    session,
    unsaved: 0,
  };
  const captions = [
    {
      id: "line",
      sessionId: 1,
      speaker: "You",
      speakerId: "you",
      text: "Try guest checkout",
      startedAt: 1,
      at: 1,
    },
  ];
  const empty = () => null;
  const props: MeetingScreenProps = {
    occurrence,
    recording,
    captions: [],
    ended: undefined,
    loading: false,
    error: null,
    inPencil: 0,
    prototypeCount: 0,
    series: [],
    recordingBar: "Recording controls",
    composer: <form />,
    transcript: null,
    drawing: "Drawing",
    agentModels: <div data-editor="">Model choices</div>,
    visualNotes: "Board gallery",
    waiting: null,
    outcomes: null,
    hasBrief: false,
    building: false,
    item: null,
    panels: { ask: empty, pencil: empty, ideas: empty },
    openMeeting: () => <a href="/" />,
    onMoved: empty,
    onReconnect: empty,
  };
  const show = (changes: Partial<MeetingScreenProps>) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <MeetingScreen {...props} {...changes} />
        </QueryClientProvider>,
      ),
    );
  return {
    box,
    show,
    agent,
    occurrence,
    recording,
    captions,
    async close() {
      await act(() => root.unmount());
      client.clear();
      globalThis.AbortController = controller;
      leave();
    },
  };
}

test("a broken map and a throwing panel callback leave recording and transcript usable", async () => {
  const { box, show, captions, close } = await setup();
  const fail = (): never => {
    throw new Error("Test failure");
  };
  function BrokenMap() {
    return fail();
  }
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    await show({
      captions,
      drawing: <BrokenMap />,
      transcript: "Saved transcript",
      panels: {
        ask: fail,
        ideas: () => "Available prototypes",
        pencil: () => null,
      },
    });
    expect(box.textContent).toContain("Map unavailable");
    await act(() => box.querySelector<HTMLButtonElement>('button[aria-label="Ask"]')!.click());
    const details = box.querySelector('[aria-label="Details"]')!;
    expect(details.textContent).toContain("Ask unavailable");
    expect(box.textContent).toContain("Recording controls");
    expect(box.textContent).toContain("Saved transcript");
    await act(() => details.querySelectorAll("button")[1].click());
    expect(box.querySelector('[aria-label="Details"]')).toBeNull();
    await act(() =>
      box.querySelector<HTMLButtonElement>('button[aria-label="Prototypes"]')!.click(),
    );
    expect(box.querySelector('[aria-label="Details"]')?.textContent).toContain(
      "Available prototypes",
    );
  } finally {
    log.mockRestore();
    await close();
  }
});

test("meeting view icons keep keyboard selection and accessible tooltip labels", async () => {
  const { box, show, occurrence, captions, close } = await setup();
  try {
    await show({
      occurrence: { ...occurrence, kind: "meeting" },
      recording: undefined,
      captions,
      hasBrief: true,
    });
    const views = box.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Meeting view"] button[role="radio"]',
    );
    expect(Array.from(views, (view) => view.getAttribute("aria-label"))).toEqual([
      "Brief",
      "Map",
      "Visual notes",
    ]);
    const map = views[1];
    expect(map.hasAttribute("title")).toBe(false);
    await act(async () => {
      views[0].focus();
      views[0].dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(map);
    expect(map.getAttribute("aria-checked")).toBe("true");
    const tip = document.getElementById(map.getAttribute("aria-labelledby")!);
    expect(tip?.getAttribute("role")).toBe("tooltip");
    expect(tip?.textContent).toBe("Map");
  } finally {
    await close();
  }
});

test("the Prototypes badge updates independently of open items while the panel is closed", async () => {
  const { box, show, close } = await setup();
  const badge = () => box.querySelector('button[aria-label^="Prototypes"]')?.textContent;
  try {
    await show({ prototypeCount: 0 });
    expect(badge()).toBe("");
    await show({ prototypeCount: 2, inPencil: 3 });
    expect(badge()).toBe("2");
    expect(box.querySelector('button[aria-label="Open items (3)"]')?.textContent).toBe("3");
  } finally {
    await close();
  }
});

test.each(["live", "building"])(
  "Meeting Brief opens on the first %s result and respects a manual switch to Map",
  async (phase) => {
    const { box, show, agent, occurrence, recording, captions, close } = await setup();
    const live = phase === "live";
    const meeting = {
      captions,
      occurrence: { ...occurrence, kind: "meeting" as const, endedAt: live ? null : 10 },
      recording: live ? { ...recording, kind: "meeting" as const } : undefined,
      composer: null,
      building: !live,
    };
    try {
      await show(meeting);
      expect(box.textContent).toContain("Drawing");
      await show({ ...meeting, hasBrief: true, outcomes: "First decision" });
      const brief = box.querySelector('[aria-label="Meeting brief"]');
      expect(brief?.textContent).toContain("First decision");
      expect(box.querySelector('[aria-label="What was said"]')).toBeNull();
      expect(box.querySelector('button[aria-label="Hide transcript"]')).toBeNull();
      await show({ ...meeting, hasBrief: true, outcomes: "Updated decision" });
      expect(brief?.textContent).toContain("Updated decision");
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: "Meeting view", action: "setValue", args: ["map"] }],
        });
        expect(result.ok, result.error?.message).toBe(true);
      });
      await show({
        ...meeting,
        recording: undefined,
        building: false,
        hasBrief: true,
        outcomes: "Final decision",
      });
      expect(box.textContent).toContain("Drawing");
      expect(box.textContent).not.toContain("Final decision");
      expect(box.querySelector('[aria-label="What was said"]')).not.toBeNull();
      expect(box.querySelector('button[aria-label="Hide transcript"]')).not.toBeNull();
    } finally {
      await close();
    }
  },
);

test("saved Map places Play beside the transcript toggle without a replay slider", async () => {
  const { box, show, captions, occurrence, agent, close } = await setup();
  try {
    const meeting = {
      occurrence: { ...occurrence, kind: "meeting" as const, endedAt: 5000 },
      recording: undefined,
      captions: [...captions, { ...captions[0], id: "next", startedAt: 2000, at: 2000 }],
    };
    await show(meeting);
    const toggle = box.querySelector('button[aria-label="Hide transcript"]')!;
    expect(toggle.parentElement?.querySelectorAll("button")[1]?.getAttribute("aria-label")).toBe(
      "Play",
    );
    expect(box.querySelector('[role="slider"]')).toBeNull();
    await show({ ...meeting, hasBrief: true });
    expect(box.querySelector('[aria-label="Play"]')).toBeNull();
    const select = async (view: string) => {
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: "Meeting view", action: "setValue", args: [view] }],
        });
        expect(result.ok, result.error?.message).toBe(true);
      });
    };
    await select("map");
    await act(() => box.querySelector<HTMLButtonElement>('[aria-label="Play"]')!.click());
    expect(box.querySelector('[aria-label="Pause"]')).not.toBeNull();
    const views = box.querySelector('[aria-label="Meeting view"]');
    expect(views?.textContent).toContain("Brief");
    expect(views?.textContent).toContain("Visual notes");
    await select("brief");
    expect(box.querySelector('[aria-label="Meeting brief"]')).not.toBeNull();
    await select("map");
    expect(box.querySelector('[aria-label="Play"]')).not.toBeNull();
  } finally {
    await close();
  }
});

test("Agent models opens beside the map and retains drafts across closing and switching panels", async () => {
  const { box, show, captions, close } = await setup();
  const models = () => box.querySelector<HTMLButtonElement>('button[aria-label="Agent models"]')!;
  try {
    await show({ captions });
    expect(box.querySelector("[data-editor]")).toBeNull();
    await act(async () => models().click());
    const editor = box.querySelector('aside[aria-label="Agent models"] [data-editor]')!;
    expect(editor).not.toBeNull();
    expect(box.textContent).toContain("Drawing");
    const dismiss = box.querySelector<HTMLButtonElement>(
      'button[aria-label="Close agent models"]',
    )!;
    expect(document.activeElement).toBe(dismiss);
    await act(() => dismiss.click());
    expect(document.activeElement).toBe(models());
    expect(editor.closest("[hidden]")).not.toBeNull();
    await act(() => models().click());
    await act(() => box.querySelector<HTMLButtonElement>('button[aria-label="Ask"]')!.click());
    expect(editor.closest("[hidden]")).not.toBeNull();
    await act(() => models().click());
    expect(box.querySelector("[data-editor]")).toBe(editor);
    expect(editor.closest("[hidden]")).toBeNull();
  } finally {
    await close();
  }
});

test("a failed visual view and model panel can each close without losing the meeting", async () => {
  const { box, show, captions, occurrence, close } = await setup();
  function Broken(): never {
    throw new Error("Test failure");
  }
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    returnToNotes(occurrence.id);
    await show({ captions, visualNotes: <Broken />, agentModels: <Broken /> });
    const alert = box.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("Visual notes unavailable");
    await act(() => alert.querySelectorAll("button")[1].click());
    expect(box.textContent).toContain("Drawing");
    await act(() =>
      box.querySelector<HTMLButtonElement>('button[aria-label="Agent models"]')!.click(),
    );
    expect(box.querySelector('[role="alert"]')?.textContent).toContain("Agent models unavailable");
    await act(() =>
      box.querySelector<HTMLButtonElement>('button[aria-label="Close agent models"]')!.click(),
    );
    expect(box.querySelector('[role="alert"]')?.closest("[hidden]")).not.toBeNull();
    expect(box.textContent).toContain("Recording controls");
  } finally {
    log.mockRestore();
    await close();
  }
});

test("a linked note opens inside the meeting and Map leaves the editor", async () => {
  const { box, show, captions, agent, close } = await setup();
  try {
    let left = false;
    await show({
      captions,
      hasBrief: true,
      visualNotes: "Board editor",
      leaveNote: () => {
        left = true;
      },
    });
    const notes = box.querySelector('section[aria-label="Visual notes"]')!;
    expect(notes.textContent).toContain("Board editor");
    expect(box.textContent).toContain("Recording controls");
    expect(box.querySelector('[aria-label="What was said"]')).toBeNull();
    expect(box.querySelector('button[aria-label="Hide transcript"]')).toBeNull();
    expect(box.textContent).not.toContain("Drawing");
    expect(box.querySelector('aside[aria-label="Details"]')).toBeNull();
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Thought view", action: "setValue", args: ["map"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(left).toBe(true);
    await show({ captions, hasBrief: true });
    expect(box.textContent).toContain("Drawing");
  } finally {
    await close();
  }
});

test("requesting a source line from Brief reveals the Map transcript", async () => {
  const { box, show, captions, close } = await setup();
  try {
    await show({ captions, hasBrief: true, transcript: "Source line" });
    expect(box.textContent).not.toContain("Source line");
    await act(async () => goToLine("1:line"));
    expect(box.textContent).toContain("Source line");
    expect(box.textContent).toContain("Drawing");
  } finally {
    await close();
  }
});

test("Think aloud keeps Brief available during capture and after saving without graph items", async () => {
  const { box, show, agent, occurrence, recording, captions, close } = await setup();
  const brief = () => box.querySelector('[aria-label="Thought brief"]');
  try {
    await show({});
    const composer = box.querySelector("form");
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Thought view", action: "setValue", args: ["visual"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.textContent).toContain("Board gallery");
    expect(box.querySelector("form")).toBe(composer);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Thought view", action: "setValue", args: ["brief"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(brief()?.textContent).toContain("Speak or type");
    expect(box.textContent).not.toContain("Board gallery");
    await show({ captions });
    expect(brief()?.textContent).toContain("Try guest checkout");
    expect(box.querySelector("form")).toBe(composer);
    expect(box.textContent).toContain("Recording controls");
    const saved = {
      recording: undefined,
      composer: null,
      captions,
      occurrence: { ...occurrence, endedAt: 10, captionCount: captions.length },
    };
    await show({ ...saved, building: true });
    expect(brief()?.textContent).toContain("Try guest checkout");
    await show({ ...saved, summary: "A checkout pilot" });
    expect(box.querySelector('[aria-label="Focus on the brief"]')).toBeNull();
    expect(brief()?.textContent).toContain("A checkout pilot");
    expect(agent.snapshot().map((entry) => entry.label)).not.toContain("Share");
    const menu = box.querySelector<HTMLButtonElement>(
      'button[aria-label="More about this meeting"]',
    )!;
    await act(async () => menu.click());
    expect(document.body.textContent).toContain("Delete this meeting");
    expect(document.body.textContent).not.toContain("Confidential");
    await act(() => menu.click());
    await show({
      captions,
      occurrence: { ...occurrence, kind: "meeting" },
      recording: { ...recording, kind: "meeting" },
      composer: null,
    });
    expect(box.querySelector('[aria-label="Meeting view"]')?.textContent).not.toContain("Brief");
    expect(box.textContent).toContain("Drawing");
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Meeting view", action: "setValue", args: ["visual"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.textContent).toContain("Board gallery");
    expect(box.textContent).not.toContain("Drawing");
  } finally {
    await close();
  }
});
