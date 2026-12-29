import { mock } from "bun:test";
import type { DecisionModelInfo, DecisionsAskRequest } from "@microsoft/copilot-sdk";
import { DEFAULT_MODEL, type AccountRef, type ModelOption } from "@app/contracts";
import { agentsFor } from "@app/agents/copilot";
import * as runtime from "@app/agents/copilot/runtime";
import type { sessionSettings } from "@app/agents/copilot/session-settings";
export { prepare as extractPrompt } from "@app/agents/extract/prompt";
export { prepare as triagePrompt } from "@app/agents/triage/prompt";
export { reviewContext } from "@app/agents/shared/review-context";
export { schema as extractSchema } from "@app/agents/extract/schema";
type Options = Omit<Awaited<ReturnType<typeof sessionSettings>>, "github"> & {
  github: { login: string; token: string };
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
  let decision: DecisionModelInfo | undefined;
  let answerDecision: (name: string, text: string) => number;
  const decisions: DecisionsAskRequest[] = [];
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
    rpc: {
      decisions: {
        async ask(request: DecisionsAskRequest) {
          decisions.push(request);
          const { context } = request;
          if (!decision || context.kind !== "text") throw new Error("Unexpected decision request");
          return {
            model: request.model,
            answers: request.questions.map(({ name }) => ({
              kind: "boolean",
              name,
              probability: answerDecision(name, context.text),
            })),
          };
        },
      },
    },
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
    catalogueOf: async () => ({
      options: models,
      decisions: decision
        ? [
            decision,
            { ...decision, id: "another-decision", name: "Another decision", isDefault: false },
          ]
        : [],
    }),
    asAccount: async ({ login }: AccountRef) => ({ login, token: `fake:${login}` }),
    emptyWorkingDirectory: () => "isolated",
  }));
  return {
    agents: agentsFor({ host: "example.invalid", login: "synthetic" }),
    agentsFor,
    decisions,
    enableDecisions(answer: typeof answerDecision, maxQuestions = 32) {
      answerDecision = answer;
      decision = {
        id: "synthetic-decisions",
        name: "Decisions",
        isDefault: true,
        supportsRefusals: false,
        limits: {
          maxQuestions,
          minOptions: 2,
          maxOptions: 8,
          minLevels: 2,
          maxLevels: 5,
          maxRequestBytes: 32768,
          maxJsonDepth: 8,
        },
      };
    },
    opened,
    closed,
    resumed,
    abort,
  };
}
