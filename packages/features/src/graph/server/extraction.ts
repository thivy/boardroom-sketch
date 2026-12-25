import type {
  GraphStore,
  MeetingGraph,
  PipelineEventKind,
  PipelineLog,
  RemovedNode,
  StructuredModel,
} from "@app/contracts";
import { EXTRACT_INSTRUCTIONS, EXTRACT_SCHEMA, extractContext, type Labels } from "./extract";
import { planChanges, type PlanOptions, type Rejection } from "./plan";
import type { Turn } from "./turns";

/** The most turns read in one extraction call. */
export const EXTRACT_MAX_TURNS = 8;
/** How long one extraction call may take. */
export const EXTRACT_TIMEOUT_MS = 120_000;

export type ExtractionDeps = {
  graph: GraphStore;
  log: PipelineLog;
  model: StructuredModel;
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
  answer: unknown,
  labels: Labels,
  current: MeetingGraph,
  removed: readonly RemovedNode[],
  options: Pick<PlanOptions, "infersLinks"> = {},
  context: Record<string, unknown> = {},
): Promise<ExtractionResult & { adjustments: string[] }> {
  const quotes = await deps.graph.quotes(deps.graphId);
  const plan = planChanges(answer, { graph: current, labels, removed, quotes, ...options });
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

  const raw = (answer as { changes?: unknown } | null)?.changes;
  return {
    proposed: Array.isArray(raw) ? raw.length : 0,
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
  const context = extractContext(turns, current, touches, removed, before, quotes);
  const answer = await deps.model.complete(
    {
      instructions: EXTRACT_INSTRUCTIONS,
      prompt: context.prompt,
      schema: EXTRACT_SCHEMA,
      effort: "low",
    },
    signal,
  );

  const turnIds = turns.map((turn) => turn.id);
  const result = await applyPlan(
    deps,
    answer.value,
    context.labels,
    current,
    removed,
    {},
    {
      turnIds,
    },
  );
  await note(deps, "extract", {
    turnIds,
    ...result,
    promptChars: context.prompt.length,
    model: answer.model,
    ms: Date.now() - started,
  });
  return result;
}
