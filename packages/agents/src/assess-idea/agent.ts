import type { AccountRef } from "@app/contracts";
import { parseJson, structuredTurn } from "../copilot/model";
import { copilotClient, modelsOf } from "../copilot/runtime";
import { abortOnSignal, sessionSettings } from "../copilot/session-settings";
import { structuredRequest } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

type Input = {
  ideas: { title: string; status: string; lines: { speaker: string; text: string }[] }[];
  existing: { id: number; title: string }[];
};
function prepare({ ideas, existing }: Input) {
  return {
    prompt: [
      "Ideas:",
      ...ideas.flatMap((idea, index) => [
        `i${index + 1} "${idea.title}" (${idea.status})`,
        ...idea.lines.slice(0, 14).map((line) => `  ${line.speaker || "Someone"}: ${line.text}`),
      ]),
      "",
      "Prototypes already made:",
      ...(existing.length ? existing.map((poc) => `p${poc.id} "${poc.title}"`) : ["(none)"]),
    ].join("\n"),
  };
}

export const definition = structuredRequest(instructions, schema, prepare, { effort: "low" });

export async function assessIdea(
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
