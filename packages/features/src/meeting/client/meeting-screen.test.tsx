import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "../../shared/client/test-browser";
import type { MeetingScreenProps } from "./meeting-screen";

test("Think aloud keeps Brief available during capture and after saving without graph items", async () => {
  const leave = enterBrowser();
  Object.defineProperty(window, "matchMedia", {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { MeetingScreen } = await import("./meeting-screen");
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
    confidential: false,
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
    series: [],
    recordingBar: "Recording controls",
    composer: <form />,
    transcript: null,
    drawing: "Drawing",
    agentModels: <div data-editor="">Model choices</div>,
    waiting: null,
    outcomes: null,
    hasBrief: false,
    building: false,
    item: null,
    panels: { ask: empty, pencil: empty, ideas: empty, visual: empty },
    openMeeting: () => <a href="/" />,
    onMoved: empty,
    onReconnect: empty,
  };
  const show = (changes: Partial<MeetingScreenProps>) =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <MeetingScreen {...props} {...changes} />
        </QueryClientProvider>,
      ),
    );
  const brief = () => box.querySelector('[aria-label="Thought brief"]');
  try {
    await show({});
    expect(box.querySelector("[data-editor]")).toBeNull();
    const composer = box.querySelector("form");
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Thought view", action: "setValue", args: ["models"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    const editor = box.querySelector("[data-editor]");
    expect(editor).not.toBeNull();
    expect(editor?.closest("[hidden]")).toBeNull();
    expect(box.querySelector("form")).toBe(composer);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Thought view", action: "setValue", args: ["brief"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(brief()?.textContent).toContain("Speak or type");
    expect(editor?.closest("[hidden]")).not.toBeNull();
    await show({ captions });
    expect(brief()?.textContent).toContain("Try guest checkout");
    expect(box.querySelector("form")).toBe(composer);
    expect(box.textContent).toContain("Recording controls");
    expect(box.querySelector('[aria-label="Focus on the brief"]')).toBeNull();
    const saved = {
      recording: undefined,
      composer: null,
      captions,
      occurrence: { ...occurrence, endedAt: 10, captionCount: captions.length },
    };
    await show({ ...saved, building: true });
    expect(brief()?.textContent).toContain("Try guest checkout");
    await show({ ...saved, thoughtSummary: "A checkout pilot" });
    expect(brief()?.textContent).toContain("A checkout pilot");
    expect(agent.snapshot().map((entry) => entry.label)).not.toContain("Share");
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
        steps: [{ ref: "Meeting view", action: "setValue", args: ["models"] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.querySelector("[data-editor]")).toBe(editor);
    expect(editor?.closest("[hidden]")).toBeNull();
    expect(box.textContent).not.toContain("Drawing");
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});
