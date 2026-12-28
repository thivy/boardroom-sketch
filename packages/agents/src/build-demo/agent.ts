import type { AccountRef } from "@app/contracts";
import { selectedModel } from "@app/agents/copilot/model";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { instructions, visualBrief } from "@app/agents/build-demo/instructions";
import { demoPrompt, type BuildTask, type Libraries } from "@app/agents/build-demo/prompt";

type Input = {
  task: BuildTask;
  visual: boolean;
  libraries: Libraries;
  onProgress?: (text: string) => void;
};

export const PREFERRED_FOR_CODE = [
  "gpt-6-sol",
  "claude-sonnet-5.6",
  "claude-sonnet-5.5",
  "gpt-5.6-sol",
];

export async function buildDemo(
  account: AccountRef,
  { task, visual, libraries, onProgress }: Input,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const prompt = demoPrompt(task, libraries);
  const started = Date.now();
  const model = selectedModel(await modelsOf(account), PREFERRED_FOR_CODE, account);
  const client = await copilotClient();
  const session = await client.createSession({
    ...(await sessionSettings(account, signal)),
    model,
    events: { streaming: true },
    systemMessage: {
      mode: "replace",
      content: visual ? `${instructions}\n${visualBrief}` : instructions,
    },
  });
  const detach = abortOnSignal(session, signal);
  try {
    signal?.throwIfAborted();
    let text = "";
    const stop = session.on("assistant.message_delta", (event) => {
      text += event.data.deltaContent;
      onProgress?.(text);
    });
    try {
      const reply = await session.sendAndWait({ prompt }, 600_000);
      signal?.throwIfAborted();
      const content = reply?.data.content || text;
      if (!content) throw new Error("The model gave no answer");
      return { text: content, durationMs: Date.now() - started, model };
    } finally {
      stop();
    }
  } finally {
    detach();
    void session.disconnect().catch(() => {});
  }
}
