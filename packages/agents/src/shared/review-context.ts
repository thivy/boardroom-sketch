import type { GraphQuote, MeetingGraph, RemovedNode, Turn } from "@app/contracts";
import {
  CONTEXT_RULES,
  createAliases,
  graphContext,
  meetingContext,
} from "@app/agents/shared/context";
import { describeRemoved, labelTurns, orNone } from "@app/agents/shared/labels";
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

export function reviewContext({
  turns: history,
  graph,
  removed,
  quotes,
}: {
  turns: Turn[];
  graph: MeetingGraph;
  removed: readonly RemovedNode[];
  quotes: GraphQuote[];
}) {
  const turns = trimTurns(history, quotes, TRANSCRIPT_BUDGET_CHARS);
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
  return { prompt, labels, turnCount: turns.length };
}
