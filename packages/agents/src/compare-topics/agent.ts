import { type AgentAccount, structuredTurn } from "@app/agents/copilot/model";
import { copilotClient } from "@app/agents/copilot/runtime";
import { decide } from "@app/agents/copilot/decisions";
import { abortOnSignal, sessionSettings } from "@app/agents/copilot/session-settings";
import type { SeriesNode } from "@app/contracts";
import { createAliases } from "@app/agents/shared/context";
import { datedTopic } from "@app/agents/shared/topic-labels";
import { deadline, responseSchema, validate } from "@app/agents/shared/response";
import { instructions } from "@app/agents/compare-topics/instructions";
import { schema } from "@app/agents/compare-topics/schema";

function prepare({ fresh, before }: { fresh: SeriesNode[]; before: SeriesNode[] }) {
  const aliases = createAliases();
  return {
    aliases,
    prompt: [
      "Topics now:",
      ...fresh.map((topic) => `${aliases.of(topic.rootId)} ${topic.title}`),
      "",
      "Topics before:",
      ...before.map((topic) => datedTopic(topic, aliases)),
    ].join("\n"),
  };
}

const response = responseSchema(schema);
const timeoutMs = 90_000;

export async function compareTopics(
  account: AgentAccount,
  input: Parameters<typeof prepare>[0],
  signal?: AbortSignal,
) {
  const started = Date.now();
  const stop = deadline(signal, timeoutMs);
  const { prompt, ...context } = prepare(input);
  const pairs = input.fresh.length * input.before.length;
  if (account.decision && pairs > 0 && pairs <= account.decision.limits.maxQuestions) {
    const links = input.fresh.flatMap((now) =>
      input.before.map((before) => ({
        now: context.aliases.of(now.rootId),
        before: context.aliases.of(before.rootId),
      })),
    );
    const result = await decide(
      account,
      prompt,
      links.map(({ now, before }) => ({
        name: `${now}_${before}`,
        instructions: `Are ${now} and ${before} the same subject across meetings, such that the earlier discussion would be useful now? Shared words alone are not enough.`,
      })),
      stop,
    );
    const probabilities = result?.probabilities;
    if (result && probabilities?.every((p) => p <= 0.1 || p >= 0.9)) {
      return {
        value: { matches: links.filter((_, i) => probabilities[i] >= 0.9) },
        context,
        promptChars: prompt.length,
        durationMs: Date.now() - started,
        model: result.model,
      };
    }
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
