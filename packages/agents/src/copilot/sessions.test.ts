import { expect, mock, test } from "bun:test";
import type { AccountRef, OccurrenceTranscript, Turn } from "@app/contracts";
import { agentsFor } from "./index";
import * as runtime from "./runtime";
import type { sessionSettings } from "./session-settings";

type Options = Omit<Awaited<ReturnType<typeof sessionSettings>>, "github"> & {
  github: { login: string };
  sessionId?: string;
  events: { streaming: boolean };
  systemMessage: { mode: string };
};

test("all agents use the bound identity and restricted settings; only Ask resumes", async () => {
  const original = { ...runtime };
  const saved = new Set<string>();
  const opened: Options[] = [];
  const closed = new Set<Options>();
  const resumed: string[] = [];
  let response: unknown;
  let cancel: AbortController | undefined;
  const abort = mock(async () => {});
  function open(options: Options) {
    opened.push(options);
    if (options.sessionId) saved.add(options.sessionId);
    return {
      on(_event: string, handle: (event: { data: { deltaContent: string } }) => void) {
        for (const deltaContent of ["one", "two"]) handle({ data: { deltaContent } });
        return () => {};
      },
      async sendAndWait() {
        cancel?.abort();
        return { data: { content: options.events.streaming ? "" : JSON.stringify(response) } };
      },
      abort,
      async disconnect() {
        closed.add(options);
      },
    };
  }
  const client = {
    createSession: open,
    getSessionMetadata: (id: string) => saved.has(id),
    resumeSession(id: string, options: Options) {
      resumed.push(id);
      return open(options);
    },
  };
  mock.module("./runtime", () => ({
    ...original,
    copilotClient: async () => client,
    modelsOf: async () => [{ id: "synthetic", vision: true }],
    asAccount: async ({ login }: AccountRef) => ({ login }),
    emptyWorkingDirectory: () => "isolated",
  }));
  try {
    const selected = { host: "example.invalid", login: "first" };
    const agents = agentsFor(selected);
    selected.login = "second";
    const turn: Turn = {
      id: "1",
      sessionId: 1,
      speaker: "A",
      speakerId: "a",
      lines: [{ id: "1", text: "Test" }],
      startedAt: 0,
      endedAt: 1,
    };
    const meeting = {
      turns: [turn],
      graph: { graphId: 1, occurrenceId: 1, nodes: [], edges: [] },
      removed: [],
      quotes: [],
    };
    response = { route: "batch", expects: [], touches: [], wakeConnect: false };
    await agents.triage({ ...meeting, turn, earlier: [] });
    response = { changes: [], summary: "Done" };
    await agents.extract({ ...meeting, touches: [] });
    await agents.connect(meeting);
    await agents.wrapUp(meeting);
    response = { matches: [], themes: [] };
    await agents.compareTopics({ fresh: [], before: [] });
    await agents.findThemes({ topics: [] });
    response = { question: "Why?" };
    await agents.nudge({ said: "Test", asked: [] });
    response = { kind: "none", pins: [], insights: [] };
    await agents.readPostIts({ jpegBase64: "synthetic" });
    response = { ideas: [] };
    await agents.assessIdea({ ideas: [], existing: [] });
    response = {
      title: "Test",
      audience: "Guests",
      does: ["Pay"],
      mainScreen: "Cart",
      look: "Plain",
      assumptions: [],
    };
    await agents.writeBrief({ title: "Test", lines: [] });
    response = { suggestions: [] };
    await agents.listen({ title: "Test", mainScreen: "Cart", lines: [], already: [] });
    const progress: string[] = [];
    const demo = await agents.buildDemo({
      task: { kind: "repair", html: "Test", problems: [] },
      libraries: [],
      visual: false,
      onProgress: (text) => progress.push(text),
    });
    expect(progress).toEqual(["one", "onetwo"]);
    expect(demo.text).toBe("onetwo");
    const demoSession = opened.at(-1);
    expect(closed.size).toBe(Object.keys(agents).length - 1);

    const transcript: OccurrenceTranscript = {
      occurrence: {
        id: 1,
        meetingId: "test",
        kind: "meeting",
        title: "Test",
        startedAt: 0,
        endedAt: null,
        captionCount: 0,
        confidential: false,
        sessions: [],
        speakers: [],
      },
      captions: [],
      gaps: [],
    };
    const chat = await agents.ask(transcript);
    const chatId = opened.at(-1)?.sessionId;
    if (!chatId) throw new Error("Ask did not create a resumable session");
    expect(opened.length).toBe(Object.keys(agents).length);
    expect(closed.size).toBe(opened.length - 1);
    await chat.close();
    await (await agents.ask(transcript)).close();
    expect(resumed).toHaveLength(1);
    expect(resumed[0]).toBe(chatId);
    response = {};
    await expect(agents.nudge({ said: "Test", asked: [] })).rejects.toThrow(
      "Invalid Copilot response",
    );
    cancel = new AbortController();
    await expect(agents.connect(meeting, cancel.signal)).rejects.toThrow();
    expect(abort).toHaveBeenCalledTimes(1);
    await (await agentsFor(selected).ask(transcript)).close();
    expect(resumed).toHaveLength(1);
    expect(closed.size).toBe(opened.length);
    for (const options of opened) {
      expect(options.github).toEqual({ login: options === opened.at(-1) ? "second" : "first" });
      expect(options.permissions.onRequest()).toEqual({ kind: "reject" });
      expect(options.tools.excludedTools).toEqual(["builtin:*", "mcp:*", "custom:*"]);
      expect(options.workingDirectory).toBe("isolated");
      expect(options.events.streaming).toBe(
        options.systemMessage.mode === "append" || options === demoSession,
      );
    }
  } finally {
    mock.module("./runtime", () => original);
  }
});
