import type { AccountRef } from "@app/contracts";
import { structuredTurn } from "@app/agents/copilot/model";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions } from "@app/agents/assess-idea/instructions";
import { schema } from "@app/agents/assess-idea/schema";

type Input = {
  ideas: { title: string; status: string; lines: { speaker: string; text: string }[] }[];
  existing: { id: number; title: string }[];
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
      "Prototypes already made:",
      ...(existing.length ? existing.map((poc) => `p${poc.id} "${poc.title}"`) : ["(none)"]),
    ].join("\n"),
  };
}

const response = responseSchema(schema);
const timeoutMs = 90_000;

export async function assessIdea(
  account: AccountRef,
  input: Parameters<typeof prepare>[0],
  signal?: AbortSignal,
) {
  const started = Date.now();
  const stop = deadline(signal, timeoutMs);
  const { prompt, ...context } = prepare(input);
  const { model, message } = structuredTurn(
    await modelsOf(account),
    { prompt, schema: response },
    account,
  );
  const client = await copilotClient();
  const session = await client.createSession({
    ...(await sessionSettings(account, stop)),
    model,
    inference: { reasoningEffort: "low" },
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
