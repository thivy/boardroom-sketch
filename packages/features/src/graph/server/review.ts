import { GraphRuleError } from "@app/contracts";
import {
  applyPlan,
  type ExtractionDeps,
  type ExtractionResult,
} from "@app/features/graph/server/extraction";
import type { Turn } from "@app/features/graph/server/turns";

export type ReviewResult = ExtractionResult & { summary?: string };

/**
 * One look across a whole graph: Connect during a meeting, over the conversation so far, and Wrap up at
 * the end, over all of it. Both propose the same kinds of change, which the same checks hold to the words.
 */
export async function reviewGraph(
  deps: ExtractionDeps,
  step: "connect" | "wrap_up",
  turns: Turn[],
  signal?: AbortSignal,
): Promise<ReviewResult> {
  const { graph, log, agents, occurrenceId, graphId } = deps;
  const started = Date.now();
  const current = await graph.getGraph(graphId);
  const removed = await graph.removedByPeople(graphId);
  const quotes = await graph.quotes(graphId);
  const wrapUp = step === "wrap_up";
  const input = { turns, graph: current, removed, quotes };
  const final = wrapUp ? await agents.wrapUp(input, signal) : undefined;
  const answer = final ?? (await agents.connect(input, signal));

  const result = await applyPlan(deps, answer.value, answer.context.labels, current, removed, {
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
      graphId,
      modelUse: answer.modelUse,
      ...result,
      turns: answer.context.turnCount,
      promptChars: answer.promptChars,
      model: answer.model,
      ms: Date.now() - started,
    })
    .catch(() => {});
  return { ...result, summary: text || undefined };
}
