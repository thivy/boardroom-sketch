import type { AccountRef } from "@app/contracts";
import { structuredTurn } from "@app/agents/copilot/model";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions } from "@app/agents/listen/instructions";
import { schema } from "@app/agents/listen/schema";

function prepare({
  title,
  mainScreen,
  lines,
  already,
}: {
  title: string;
  mainScreen: string;
  lines: { speaker: string; text: string }[];
  already: string[];
}) {
  return {
    prompt: [
      `The prototype: ${title}. ${mainScreen}`,
      "",
      "What was just said:",
      ...lines.map((line, index) => `c${index + 1} ${line.speaker || "Someone"}: ${line.text}`),
      "",
      "Already in the list:",
      ...(already.length > 0 ? already : ["(none)"]),
    ].join("\n"),
  };
}

const response = responseSchema(schema);
const timeoutMs = 60_000;

export async function listen(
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
