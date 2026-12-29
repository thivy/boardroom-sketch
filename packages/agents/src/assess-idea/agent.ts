import { type AgentAccount, structuredTurn } from "@app/agents/copilot/model";
import { copilotClient } from "@app/agents/copilot/runtime";
import { decide } from "@app/agents/copilot/decisions";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions } from "@app/agents/assess-idea/instructions";
import { schema } from "@app/agents/assess-idea/schema";

type Input = {
  ideas: { title: string; status: string; lines: { speaker: string; text: string }[] }[];
  existing: { id: string; title: string }[];
};
function prepare({ ideas, existing }: Input) {
  return {
    prompt: [
      "Ideas:",
      ...ideas.flatMap((idea, index) => [
        `i${index + 1} "${idea.title}" (${idea.status})`,
        ...idea.lines.slice(0, 14).map((line) => `  ${line.speaker || "Someone"}: ${line.text}`),
      ]),
      "",
      "Ideas already captured, including ones with prototypes:",
      ...(existing.length
        ? existing.map((idea) => `${idea.id} ${JSON.stringify(idea.title)}`)
        : ["(none)"]),
    ].join("\n"),
  };
}

const response = responseSchema(schema);
const timeoutMs = 90_000;

/** A positive screen only admits an action to the existing assessment, never to the build queue. */
export async function screenActions(
  account: AgentAccount,
  titles: string[],
  beforeSend: () => void,
) {
  const batch = titles.slice(0, account.decision?.limits.maxQuestions ?? 0);
  const result = await decide(
    account,
    batch.map((title, i) => `a${i + 1}: ${JSON.stringify(title)}`).join("\n"),
    batch.map((_, i) => ({
      name: `a${i + 1}`,
      instructions: `Does action a${i + 1} describe a user-facing feature, screen or interaction that could be demonstrated in a browser? Exclude administrative work, documents, dates, policy and backend-only tasks.`,
    })),
    undefined,
    beforeSend,
  );
  return { model: result?.model, value: result?.probabilities?.map((p) => p >= 0.8) ?? [] };
}

export async function assessIdea(
  account: AgentAccount,
  input: Parameters<typeof prepare>[0],
  signal?: AbortSignal,
) {
  const started = Date.now();
  const stop = deadline(signal, timeoutMs);
  const { prompt, ...context } = prepare(input);
  const { model, message } = structuredTurn({ prompt, schema: response }, account);
  const client = await copilotClient();
  const session = await client.createSession({
    ...(await sessionSettings(account, stop)),
    model,
    events: { streaming: false },
    systemMessage: { mode: "replace", content: instructions },
  });
  const detach = abortOnSignal(session, stop);
  try {
    stop.throwIfAborted();
    const reply = await session.sendAndWait(message, timeoutMs);
    stop.throwIfAborted();
    return {
      value: validate(schema, reply?.data.content),
      context,
      promptChars: prompt.length,
      durationMs: Date.now() - started,
      model,
    };
  } finally {
    detach();
    void session.disconnect().catch(() => {});
  }
}
