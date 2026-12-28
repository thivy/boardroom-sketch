import type { AccountRef } from "@app/contracts";
import { structuredTurn } from "@app/agents/copilot/model";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import type { SeriesNode } from "@app/contracts";
import { createAliases } from "@app/agents/shared/context";
import { datedTopic } from "@app/agents/shared/topic-labels";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions } from "@app/agents/find-themes/instructions";
import { schema } from "@app/agents/find-themes/schema";

function prepare({ topics }: { topics: SeriesNode[] }) {
  const aliases = createAliases();
  return {
    aliases,
    prompt: [
      "Topics, with the day of the meeting each came up in:",
      ...topics.map((topic) => datedTopic(topic, aliases)),
    ].join("\n"),
  };
}

const response = responseSchema(schema);
const timeoutMs = 90_000;

export async function findThemes(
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
