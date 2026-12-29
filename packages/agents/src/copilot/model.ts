import type { AccountRef } from "@app/contracts";
import type { DecisionModelInfo } from "@microsoft/copilot-sdk";

export type AgentAccount = AccountRef & {
  model: string;
  effort?: string;
  decision?: DecisionModelInfo;
};

export function structuredTurn(
  {
    prompt,
    schema,
    jpegBase64,
  }: { prompt: string; schema: Record<string, unknown>; jpegBase64?: string },
  account: AgentAccount,
) {
  const message = { prompt, responseSchema: schema };
  if (jpegBase64 === undefined) return { model: account.model, message };
  return {
    model: account.model,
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
