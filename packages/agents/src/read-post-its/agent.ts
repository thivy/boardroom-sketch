import type { AccountRef } from "@app/contracts";
import { structuredTurn } from "@app/agents/copilot/model";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions, prompt } from "@app/agents/read-post-its/instructions";
import { schema } from "@app/agents/read-post-its/schema";

const response = responseSchema(schema);
const timeoutMs = 90_000;

export async function readPostIts(
  account: AccountRef,
  input: { jpegBase64: string; masked?: boolean },
  signal?: AbortSignal,
) {
  const started = Date.now();
  const stop = deadline(signal, timeoutMs);
  const { model, message } = structuredTurn(
    await modelsOf(account),
    {
      prompt: input.masked
        ? `${prompt}\nFor this masked or cropped reading never use illustration. Trace visible parts using paths instead.`
        : prompt,
      schema: response,
      jpegBase64: input.jpegBase64,
    },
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
      promptChars: prompt.length,
      durationMs: Date.now() - started,
      model,
    };
  } finally {
    detach();
    void session.disconnect().catch(() => {});
  }
}
