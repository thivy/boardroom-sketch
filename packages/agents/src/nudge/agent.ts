import type { AccountRef } from "@app/contracts";
import { parseJson, structuredTurn } from "../copilot/model";
import { copilotClient, modelsOf } from "../copilot/runtime";
import { abortOnSignal, sessionSettings } from "../copilot/session-settings";
import { structuredRequest } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

const NUDGE_TAIL_CHARS = 3_000;
function prepare({ said, asked }: { said: string; asked: string[] }) {
  return {
    prompt: [
      "What they have said:",
      said.slice(-NUDGE_TAIL_CHARS),
      "",
      "Questions already asked, do not repeat them:",
      ...(asked.length > 0 ? asked.slice(-8) : ["(none)"]),
    ].join("\n"),
  };
}

export const definition = structuredRequest(instructions, schema, prepare, {
  effort: "low",
  timeoutMs: 60_000,
});

export async function nudge(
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
