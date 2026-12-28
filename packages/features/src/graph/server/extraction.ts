import type { Agents, AgentResult, Labels } from "@app/agents";
import type {
  GraphStore,
  MeetingGraph,
  PipelineEventKind,
  PipelineLog,
  RemovedNode,
} from "@app/contracts";

import { planChanges, type PlanOptions, type Rejection } from "@app/features/graph/server/plan";
import type { Turn } from "@app/features/graph/server/turns";

/** The most turns read in one extraction call. */
export const EXTRACT_MAX_TURNS = 8;
export type ExtractionDeps = {
  graph: GraphStore;
  log: PipelineLog;
  agents: Pick<Agents, "extract" | "connect" | "wrapUp">;
  occurrenceId: number;
  graphId: number;
};

export type ExtractionResult = {
  /** Changes the model proposed. */
  proposed: number;
  /** Changes the graph accepted. */
  accepted: number;
  /** Changes dropped by the checks or refused by the graph. */
  rejected: number;
};

const note = (
  { log, occurrenceId }: ExtractionDeps,
  kind: PipelineEventKind,
  detail: Record<string, unknown>,
) => log.record(occurrenceId, kind, detail).catch(() => {});

/** Checks an answer, applies what survives in one transaction, and logs everything that did not. */
export async function applyPlan(
  deps: ExtractionDeps,
  answer: AgentResult<"extract" | "connect" | "wrapUp">,
  labels: Labels,
  current: MeetingGraph,
  removed: readonly RemovedNode[],
  options: Pick<PlanOptions, "infersLinks"> = {},
  context: Record<string, unknown> = {},
): Promise<ExtractionResult & { adjustments: string[] }> {
  const quotes = await deps.graph.quotes(deps.graphId);
  const plan = planChanges(answer.changes, { graph: current, labels, removed, quotes, ...options });
  const results =
    plan.commands.length > 0 ? await deps.graph.apply(plan.commands, { source: "stated" }) : [];
  const rejections: Rejection[] = [...plan.rejections];
  results.forEach((result, position) => {
    if (!result.ok) {
      rejections.push({
        index: plan.origins[position],
        op: plan.commands[position].kind,
        reason: `${result.code}: ${result.message}`,
        change: plan.commands[position],
      });
    }
  });
  for (const rejection of rejections) await note(deps, "rejection", { ...context, ...rejection });

  return {
    proposed: answer.changes.length,
    accepted: results.filter((item) => item.ok).length,
    rejected: rejections.length,
    adjustments: plan.adjustments,
  };
}

/**
 * One Extract step: asks the model what a batch of turns changes in the graph, checks the answer, and
 * applies what survives. Rejects when the model call fails, so the caller decides whether to retry.
 */
export async function extractTurns(
  deps: ExtractionDeps,
  turns: Turn[],
  touches: string[],
  signal: AbortSignal,
  before: Turn[] = [],
): Promise<ExtractionResult> {
  const started = Date.now();
  const current = await deps.graph.getGraph(deps.graphId);
  const removed = await deps.graph.removedByPeople(deps.graphId);
  const quotes = await deps.graph.quotes(deps.graphId);
  const answer = await deps.agents.extract(
    { turns, graph: current, touches, removed, before, quotes },
    signal,
  );

  const turnIds = turns.map((turn) => turn.id);
  const result = await applyPlan(
    deps,
    answer.value,
    answer.context.labels,
    current,
    removed,
    {},
    {
      turnIds,
    },
  );
  await note(deps, "extract", {
    graphId: deps.graphId,
    modelUse: answer.modelUse,
    turnIds,
    ...result,
    promptChars: answer.promptChars,
    model: answer.model,
    ms: Date.now() - started,
  });
  return result;
}
