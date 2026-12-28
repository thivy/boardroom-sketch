import { mock } from "bun:test";
import { DEFAULT_MODEL, type AccountRef, type ModelOption } from "@app/contracts";
import { agentsFor } from "@app/agents/copilot";
import * as runtime from "@app/agents/copilot/runtime";
import type { sessionSettings } from "@app/agents/copilot/session-settings";
export { prepare as extractPrompt } from "@app/agents/extract/prompt";
export { prepare as triagePrompt } from "@app/agents/triage/prompt";
export { reviewContext } from "@app/agents/shared/review-context";
export { schema as extractSchema } from "@app/agents/extract/schema";
type Options = Omit<Awaited<ReturnType<typeof sessionSettings>>, "github"> & {
  github: { login: string };
  sessionId?: string;
  model?: string;
  events: { streaming: boolean };
  systemMessage: { mode: string; content: string };
};

const original = { ...runtime };
export function restoreCopilot() {
  mock.module("@app/agents/copilot/runtime", () => original);
}

export type FakeRequest = {
  prompt: string;
  instructions: string;
  responseSchema?: Record<string, unknown>;
  attachments?: { data: string }[];
  timeoutMs: number;
};
export function fakeCopilot(
  respond: (request: FakeRequest) => unknown,
  models: ModelOption[] = [
    { id: DEFAULT_MODEL, vision: true, efforts: ["low", "medium", "high"] },
    { id: "synthetic", vision: true, efforts: ["low", "high"] },
  ],
) {
  const saved = new Set<string>();
  const opened: Options[] = [];
  const closed = new Set<Options>();
  const resumed: string[] = [];
  const abort = mock(async () => {});
  function open(options: Options) {
    opened.push(options);
    if (options.sessionId) saved.add(options.sessionId);
    return {
      on(_event: string, handle: (event: { data: { deltaContent: string } }) => void) {
        for (const deltaContent of ["one", "two"]) handle({ data: { deltaContent } });
        return () => {};
      },
      async sendAndWait(
        message: Pick<FakeRequest, "prompt" | "responseSchema" | "attachments">,
        timeoutMs: number,
      ) {
        const value = await respond({
          ...message,
          timeoutMs,
          instructions: options.systemMessage.content,
        });
        return {
          data: {
            content: options.events.streaming
              ? typeof value === "string"
                ? value
                : ""
              : JSON.stringify(value),
          },
        };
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
  mock.module("@app/agents/copilot/runtime", () => ({
    ...original,
    copilotClient: async () => client,
    modelsOf: async () => models,
    asAccount: async ({ login }: AccountRef) => ({ login }),
    emptyWorkingDirectory: () => "isolated",
  }));
  return {
    agents: agentsFor({ host: "example.invalid", login: "synthetic" }),
    agentsFor,
    opened,
    closed,
    resumed,
    abort,
  };
}
