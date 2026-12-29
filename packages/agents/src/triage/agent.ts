import { type AgentAccount, structuredTurn } from "@app/agents/copilot/model";
import { copilotClient } from "@app/agents/copilot/runtime";
import { decide } from "@app/agents/copilot/decisions";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import { prepare } from "@app/agents/triage/prompt";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions, decisionQuestions } from "@app/agents/triage/instructions";
import { EXPECTS, RetryTriageWithChat, schema } from "@app/agents/triage/schema";

const response = responseSchema(schema);
const timeoutMs = 30_000;

async function classify(
  account: AgentAccount,
  prompt: string,
  threads: string[],
  stop: AbortSignal,
) {
  const result = await decide(account, prompt, decisionQuestions(threads), stop);
  if (!result) return;
  const { probabilities } = result;
  if (!probabilities || probabilities.some((v) => v > 0.2 && v < 0.8))
    throw new RetryTriageWithChat("Inconclusive decision; use chat Triage");
  const [filler, wake, ...signals] = probabilities;
  const expects = EXPECTS.filter((_, i) => signals[i] >= 0.8);
  const touches = threads.filter((_, i) => signals[i + EXPECTS.length] >= 0.8);
  const wakeConnect = wake >= 0.8;
  const skip = filler >= 0.95 && !expects.length && !touches.length && !wakeConnect;
  if (!skip && (!expects.length || filler >= 0.8))
    throw new RetryTriageWithChat("Conflicting decision; use chat Triage");
  const urgent = expects.some((s) => s === "decision" || s === "commitment" || s === "correction");
  return {
    model: result.model,
    value: schema.parse({
      route: skip ? "skip" : urgent ? "extract_now" : "batch",
      expects,
      touches,
      wakeConnect,
    }),
  };
}

export async function triage(
  account: AgentAccount,
  input: Parameters<typeof prepare>[0],
  signal?: AbortSignal,
  tryDecision = false,
) {
  const started = Date.now();
  const stop = deadline(signal, timeoutMs);
  const { prompt, threadIds, ...context } = prepare(input);
  if (tryDecision && account.decision) {
    const result = await classify(account, prompt, threadIds, stop);
    if (result)
      return { ...result, context, promptChars: prompt.length, durationMs: Date.now() - started };
  }
  const { model, message } = structuredTurn({ prompt, schema: response }, account);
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
