import { agents } from "@app/agents";
import {
  GraphRuleError,
  type GraphQuote,
  type MeetingGraph,
  type RemovedNode,
} from "@app/contracts";
import { CONTEXT_RULES, createAliases, graphContext, meetingContext } from "./context";
import { describeRemoved, labelTurns, orNone, type Labels } from "./extract";
import { applyPlan, type ExtractionDeps, type ExtractionResult } from "./extraction";
import type { Turn } from "./turns";

/** How long a look across the whole graph may take. */
export const REVIEW_TIMEOUT_MS = 180_000;
/** About 30,000 tokens of transcript. A longer meeting keeps its quoted lines and its last part. */
const TRANSCRIPT_BUDGET_CHARS = 120_000;
const GRAPH_BUDGET_CHARS = 40_000;

/** The whole conversation if it fits; otherwise the lines items were built from and the last part of it. */
export function trimTurns(turns: Turn[], quotes: readonly GraphQuote[], budget: number): Turn[] {
  const size = (turn: Turn) => turn.lines.reduce((sum, line) => sum + line.text.length + 20, 0);
  const total = turns.reduce((sum, turn) => sum + size(turn), 0);
  if (total <= budget) return turns;

  const quoted = new Set(quotes.map((quote) => `${quote.sessionId}:${quote.captionId}`));
  const matters = (turn: Turn) =>
    turn.lines.some((line) => quoted.has(`${turn.sessionId}:${line.id}`));
  const kept = new Set<Turn>();
  let left = budget;
  for (const turn of [...turns.filter(matters), ...turns.toReversed()]) {
    if (kept.has(turn)) continue;
    if (size(turn) > left) continue;
    kept.add(turn);
    left -= size(turn);
  }
  return turns.filter((turn) => kept.has(turn));
}

function reviewContext(
  turns: Turn[],
  graph: MeetingGraph,
  removed: readonly RemovedNode[],
  quotes: GraphQuote[],
) {
  const aliases = createAliases();
  const { labels, text, people } = labelTurns(turns, aliases);
  const recent = turns
    .slice(-2)
    .flatMap((turn) => turn.lines.map((line) => line.text))
    .join(" ");
  const { topicLines, items, edges } = graphContext(
    graph,
    meetingContext(graph, recent, quotes),
    aliases,
    GRAPH_BUDGET_CHARS,
    true,
  );
  const prompt = [
    "People:",
    ...people,
    "",
    "What was said (quote only from these lines):",
    ...text,
    "",
    CONTEXT_RULES,
    "Topics:",
    ...orNone(topicLines),
    "",
    "Items:",
    ...orNone(items),
    "",
    "Links among them:",
    ...orNone(edges),
    ...(removed.length > 0
      ? ["", "Removed by a person, never add again:", ...describeRemoved(removed)]
      : []),
  ].join("\n");
  return { prompt, labels };
}

export type ReviewResult = ExtractionResult & { summary?: string };

/**
 * One look across a whole graph: Connect during a meeting, over the conversation so far, and Wrap up at
 * the end, over all of it. Both propose the same kinds of change, which the same checks hold to the words.
 */
export async function reviewGraph(
  deps: ExtractionDeps,
  step: "connect" | "wrap_up",
  turns: Turn[],
  signal: AbortSignal,
): Promise<ReviewResult> {
  const { graph, log, model, occurrenceId, graphId } = deps;
  const started = Date.now();
  const current = await graph.getGraph(graphId);
  const removed = await graph.removedByPeople(graphId);
  const quotes = await graph.quotes(graphId);
  const read = trimTurns(turns, quotes, TRANSCRIPT_BUDGET_CHARS);
  const context: { prompt: string; labels: Labels } = reviewContext(read, current, removed, quotes);
  const wrapUp = step === "wrap_up";
  const input = { prompt: context.prompt };
  const final = wrapUp ? await agents.wrapUp.run(model, input, signal) : undefined;
  const answer = final ?? (await agents.connect.run(model, input, signal));

  const result = await applyPlan(deps, answer.value, context.labels, current, removed, {
    infersLinks: true,
  });
  const text = final?.value.summary.trim() ?? "";
  if (text) {
    await graph.setSummary(graphId, { text, at: Date.now() }).catch((error) => {
      // The version can be discarded while the model is still writing.
      if (!(error instanceof GraphRuleError)) throw error;
    });
  }
  await log
    .record(occurrenceId, step, {
      ...result,
      turns: read.length,
      promptChars: context.prompt.length,
      model: answer.model,
      ms: Date.now() - started,
    })
    .catch(() => {});
  return { ...result, summary: text || undefined };
}
