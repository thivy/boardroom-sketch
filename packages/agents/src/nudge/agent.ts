import type { AccountRef } from "@app/contracts";
import { structuredTurn } from "@app/agents/copilot/model";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions } from "@app/agents/nudge/instructions";
import { schema } from "@app/agents/nudge/schema";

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

const response = responseSchema(schema);
const timeoutMs = 60_000;

export async function nudge(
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
