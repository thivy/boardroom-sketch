import type { ModelsForAccount, StructuredRequest } from "@app/contracts";
import { NO_TOOLS, asAccount, copilotClient, emptyWorkingDirectory, modelsOf } from "./runtime";

/** How long one typed answer may take. */
const CALL_TIMEOUT_MS = 90_000;
/** A whole page of code takes far longer to write. */
const WRITE_TIMEOUT_MS = 10 * 60_000;

/**
 * Models that answered the graph prompts well in testing, best first. Names change. `claude-haiku-5.5`
 * is left out: it answered the typed prompts with empty placeholders (it picks the smallest branch of
 * an `anyOf`). The first one the account can use is chosen; failing that, the runtime's own choice
 * applies, which in practice is a weak model that answers these prompts poorly.
 */
const PREFERRED = ["gpt-5.6-luna", "mai-code-2-flash"];

/**
 * Models that wrote good prototypes in testing, best first. All took 40 to 75 seconds for the same page.
 * `gpt-5.6-sol-fast` was as good and 5 seconds quicker, but costs four times as much.
 */
const PREFERRED_FOR_CODE = ["gpt-6-sol", "claude-sonnet-5.6", "claude-sonnet-5.5", "gpt-5.6-sol"];

type Catalog = Awaited<ReturnType<typeof modelsOf>>;

const firstOf = (available: Catalog, wanted: string[]) =>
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
function parseJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  try {
    return JSON.parse(fenced ? fenced[1] : trimmed);
  } catch {
    throw new Error(`The model did not answer with JSON: ${trimmed.slice(0, 200)}`);
  }
}

/**
 * Typed answers and long written ones through the Microsoft Copilot SDK. Each call is a session of its
 * own with no tools, so the model sees only what the call gives it, and each runs as the account it was
 * made for. Calls count against that account's Copilot usage.
 */
export const copilotModels: ModelsForAccount = {
  structured: (account) => ({
    async complete(request, signal) {
      signal?.throwIfAborted();
      const started = Date.now();
      const { instructions, effort } = request;
      const { model, message } = structuredTurn(await modelsOf(account), request);
      const session = await (
        await copilotClient()
      ).createSession({
        model,
        github: await asAccount(account),
        ...(effort && { inference: { reasoningEffort: effort } }),
        workingDirectory: emptyWorkingDirectory(),
        events: { streaming: false },
        tools: { excludedTools: NO_TOOLS },
        permissions: { onRequest: () => ({ kind: "reject" }) },
        systemMessage: { mode: "replace", content: instructions },
      });

      const abort = () => void session.abort().catch(() => {});
      signal?.addEventListener("abort", abort, { once: true });
      try {
        signal?.throwIfAborted();
        const reply = await session.sendAndWait(message, CALL_TIMEOUT_MS);
        signal?.throwIfAborted();
        const content = reply?.data.content;
        if (!content) throw new Error("The model gave no answer");
        return { value: parseJson(content), durationMs: Date.now() - started, model };
      } finally {
        signal?.removeEventListener("abort", abort);
        void session.disconnect().catch(() => {});
      }
    },
  }),

  code: (account) => ({
    async write({ instructions, prompt, onProgress }, signal) {
      signal?.throwIfAborted();
      const started = Date.now();
      const model = firstOf(await modelsOf(account), PREFERRED_FOR_CODE);
      const session = await (
        await copilotClient()
      ).createSession({
        model,
        github: await asAccount(account),
        workingDirectory: emptyWorkingDirectory(),
        events: { streaming: true },
        tools: { excludedTools: NO_TOOLS },
        permissions: { onRequest: () => ({ kind: "reject" }) },
        systemMessage: { mode: "replace", content: instructions },
      });

      let text = "";
      const stop = session.on("assistant.message_delta", (event) => {
        text += event.data.deltaContent;
        onProgress?.(text);
      });
      const abort = () => void session.abort().catch(() => {});
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const reply = await session.sendAndWait({ prompt }, WRITE_TIMEOUT_MS);
        signal?.throwIfAborted();
        const content = reply?.data.content || text;
        if (!content) throw new Error("The model gave no answer");
        return { text: content, durationMs: Date.now() - started, model };
      } finally {
        stop();
        signal?.removeEventListener("abort", abort);
        void session.disconnect().catch(() => {});
      }
    },
  }),
};
