import type { AccountRef } from "@app/contracts";
import { parseJson, structuredTurn } from "../copilot/model";
import { copilotClient, modelsOf } from "../copilot/runtime";
import { abortOnSignal, sessionSettings } from "../copilot/session-settings";
import type { SeriesNode } from "@app/contracts";
import { createAliases } from "../shared/context";
import { datedTopic } from "../shared/topic-labels";
import { structuredRequest } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

function prepare({ fresh, before }: { fresh: SeriesNode[]; before: SeriesNode[] }) {
  const aliases = createAliases();
  return {
    aliases,
    prompt: [
      "Topics now:",
      ...fresh.map((topic) => `${aliases.of(topic.rootId)} ${topic.title}`),
      "",
      "Topics before:",
      ...before.map((topic) => datedTopic(topic, aliases)),
    ].join("\n"),
  };
}

export const definition = structuredRequest(instructions, schema, prepare, { effort: "low" });

export async function compareTopics(
  account: AccountRef,
  input: Parameters<typeof definition.prepare>[0],
  signal?: AbortSignal,
) {
  const started = Date.now();
  const { data, stop, validate } = definition.request(input, signal);
  const { model, message } = structuredTurn(await modelsOf(account), data);
  const client = await copilotClient();
  const session = await client.createSession({
    ...(await sessionSettings(account, stop)),
    model,
    inference: { reasoningEffort: data.effort },
    events: { streaming: false },
    systemMessage: { mode: "replace", content: instructions },
  });
  const detach = abortOnSignal(session, stop);
  try {
    stop.throwIfAborted();
    const reply = await session.sendAndWait(message, data.timeoutMs);
    return validate({
      value: parseJson(reply?.data.content),
      durationMs: Date.now() - started,
      model,
    });
  } finally {
    detach();
    void session.disconnect().catch(() => {});
  }
}
