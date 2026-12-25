import type { AccountRef } from "@app/contracts";
import { parseJson, structuredTurn } from "../copilot/model";
import { copilotClient, modelsOf } from "../copilot/runtime";
import { abortOnSignal, sessionSettings } from "../copilot/session-settings";
import { structuredRequest } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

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

export const definition = structuredRequest(instructions, schema, prepare, {
  effort: "low",
  timeoutMs: 60_000,
});

export async function listen(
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
