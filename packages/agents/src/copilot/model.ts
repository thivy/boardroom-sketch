import { ModelUnavailableError, type AccountRef } from "@app/contracts";
import type { modelsOf } from "@app/agents/copilot/runtime";

export type AgentAccount = AccountRef & { model?: string };

/**
 * Models that answered the graph prompts well in testing, best first. Names change. `claude-haiku-5.5`
 * is left out: it answered the typed prompts with empty placeholders (it picks the smallest branch of
 * an `anyOf`). The first one the account can use is chosen; failing that, the runtime's own choice
 * applies, which in practice is a weak model that answers these prompts poorly.
 */
export const PREFERRED = ["gpt-5.6-luna", "mai-code-2-flash"];

type Catalog = Awaited<ReturnType<typeof modelsOf>>;

export const firstOf = (available: Catalog, wanted: readonly string[]) =>
  wanted.find((id) => available.some((item) => item.id === id));

export function selectedModel(
  available: Catalog,
  preferred: readonly string[],
  account?: AgentAccount,
) {
  if (!account?.model) return firstOf(available, preferred);
  if (!available.some((item) => item.id === account.model))
    throw new ModelUnavailableError(
      `${account.model} is unavailable for this job. Open Agent models in this meeting or thought.`,
    );
  return account.model;
}

export function structuredTurn(
  available: Catalog,
  {
    prompt,
    schema,
    jpegBase64,
  }: { prompt: string; schema: Record<string, unknown>; jpegBase64?: string },
  account?: AgentAccount,
) {
  const message = { prompt, responseSchema: schema };
  if (jpegBase64 === undefined)
    return { model: selectedModel(available, PREFERRED, account), message };
  const vision = available.filter((item) => item.vision);
  if (!vision.length)
    throw new ModelUnavailableError("No Copilot vision model is available on this account.");
  return {
    model: selectedModel(vision, PREFERRED, account) ?? vision[0].id,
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
