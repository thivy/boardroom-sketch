import type { AccountRef } from "@app/contracts";
import { parseJson, structuredTurn } from "../copilot/model";
import { copilotClient, modelsOf } from "../copilot/runtime";
import { abortOnSignal, sessionSettings } from "../copilot/session-settings";
import { structuredRequest } from "../shared/structured-agent";
import { instructions, prompt } from "./instructions";
import { schema } from "./schema";

export const definition = structuredRequest(
  instructions,
  schema,
  ({ jpegBase64 }: { jpegBase64: string }) => ({ prompt, jpegBase64 }),
);

export async function readPostIts(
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
