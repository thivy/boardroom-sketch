import type { AccountRef, StructuredModel, StructuredRequest } from "@app/contracts";
import { copilotClient, modelsOf } from "./runtime";
import { sessionSettings, abortOnSignal } from "./session-settings";

/** How long one typed answer may take. */
const CALL_TIMEOUT_MS = 90_000;

/**
 * Models that answered the graph prompts well in testing, best first. Names change. `claude-haiku-5.5`
 * is left out: it answered the typed prompts with empty placeholders (it picks the smallest branch of
 * an `anyOf`). The first one the account can use is chosen; failing that, the runtime's own choice
 * applies, which in practice is a weak model that answers these prompts poorly.
 */
const PREFERRED = ["gpt-5.6-luna", "mai-code-2-flash"];

type Catalog = Awaited<ReturnType<typeof modelsOf>>;

export const firstOf = (available: Catalog, wanted: string[]) =>
  wanted.find((id) => available.some((item) => item.id === id));

export function structuredTurn(
  available: Catalog,
  { prompt, schema, jpegBase64 }: StructuredRequest,
) {
  const message = { prompt, responseSchema: schema };
  if (jpegBase64 === undefined) return { model: firstOf(available, PREFERRED), message };
  const vision = available.filter((item) => item.vision);
  if (!vision.length) throw new Error("No Copilot vision model is available on this account.");
  return {
    model: firstOf(vision, PREFERRED) ?? vision[0].id,
    message: {
      ...message,
      attachments: [
        {
          type: "blob" as const,
          mimeType: "image/jpeg",
          data: jpegBase64,
          displayName: "board.jpg",
        },
      ],
    },
  };
}

/** The answer, parsed; some models wrap JSON in a code fence even when asked for JSON only. */
export function parseJson(text: string | undefined): unknown {
  if (!text) throw new Error("The model gave no answer");
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  try {
    return JSON.parse(fenced ? fenced[1] : trimmed);
  } catch {
    throw new Error(`The model did not answer with JSON: ${trimmed.slice(0, 200)}`);
  }
}

export function structuredModel(account: AccountRef): StructuredModel {
  return {
    async complete(request, signal) {
      signal?.throwIfAborted();
      const started = Date.now();
      const { model, message } = structuredTurn(await modelsOf(account), request);
      const { instructions, effort } = request;
      const client = await copilotClient();
      const session = await client.createSession({
        ...(await sessionSettings(account, signal)),
        model,
        ...(effort && { inference: { reasoningEffort: effort } }),
        events: { streaming: false },
        systemMessage: { mode: "replace", content: instructions },
      });
      const detach = abortOnSignal(session, signal);
      try {
        signal?.throwIfAborted();
        const reply = await session.sendAndWait(message, request.timeoutMs ?? CALL_TIMEOUT_MS);
        signal?.throwIfAborted();
        return { value: parseJson(reply?.data.content), durationMs: Date.now() - started, model };
      } finally {
        detach();
        void session.disconnect().catch(() => {});
      }
    },
  };
}
