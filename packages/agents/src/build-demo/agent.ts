import type { AccountRef, WriteRequest } from "@app/contracts";
import { firstOf } from "../copilot/model";
import { copilotClient, modelsOf } from "../copilot/runtime";
import { abortOnSignal, sessionSettings } from "../copilot/session-settings";
import { instructions, visualBrief } from "./instructions";
import { demoPrompt, type BuildTask, type Libraries } from "./prompt";

type Input = {
  task: BuildTask;
  visual: boolean;
  libraries: Libraries;
  onProgress?: WriteRequest["onProgress"];
};

export function buildDemo(account: AccountRef, input: Input, signal?: AbortSignal) {
  return writeCode(account, prepareDemo(input), signal);
}

export function prepareDemo({ task, visual, libraries, onProgress }: Input) {
  return {
    instructions: visual
      ? `${instructions}
${visualBrief}`
      : instructions,
    prompt: demoPrompt(task, libraries),
    onProgress,
  };
}

const PREFERRED_FOR_CODE = ["gpt-6-sol", "claude-sonnet-5.6", "claude-sonnet-5.5", "gpt-5.6-sol"];

export async function writeCode(
  account: AccountRef,
  { instructions, prompt, onProgress, timeoutMs = 600_000 }: WriteRequest,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const started = Date.now();
  const model = firstOf(await modelsOf(account), PREFERRED_FOR_CODE);
  const client = await copilotClient();
  const session = await client.createSession({
    ...(await sessionSettings(account, signal)),
    model,
    events: { streaming: true },
    systemMessage: { mode: "replace", content: instructions },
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
      const reply = await session.sendAndWait({ prompt }, timeoutMs);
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
