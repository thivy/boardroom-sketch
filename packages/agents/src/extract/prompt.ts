import type { GraphQuote, MeetingGraph, RemovedNode, Turn } from "@app/contracts";
import {
  CONTEXT_RULES,
  createAliases,
  graphContext,
  meetingContext,
  withinBudget,
} from "@app/agents/shared/context";
import { describeRemoved, labelTurns, orNone } from "@app/agents/shared/labels";
/** About 2,500 tokens of graph context: what the model may link to. */
const CONTEXT_BUDGET_CHARS = 10_000;
const PREVIOUS_TURN_CHARS = 6_000;

/** The prompt for a batch of turns, and the labels needed to read the answer. */
export function prepare({
  turns,
  graph,
  touches,
  removed = [],
  before = [],
  quotes = [],
  focus,
}: {
  turns: Turn[];
  graph: MeetingGraph;
  touches: string[];
  removed?: readonly RemovedNode[];
  before?: Turn[];
  quotes?: readonly GraphQuote[];
  focus?: { types: string[]; topic?: string };
}) {
  const aliases = createAliases();
  const previous = before.filter((turn) => turn.lines.length > 0).slice(-2);
  const { labels, text, people } = labelTurns([...previous, ...turns], aliases);
  const previousLines = previous.reduce((sum, turn) => sum + turn.lines.length, 0);
  const earlierLines = withinBudget(text.slice(0, previousLines), PREVIOUS_TURN_CHARS);
  const turnLines = text.slice(previousLines);

  const spoken = [...previous, ...turns]
    .flatMap((turn) => turn.lines.map((line) => line.text))
    .join(" ");
  const { topicLines, items, edges } = graphContext(
    graph,
    meetingContext(graph, spoken, quotes, touches),
    aliases,
    CONTEXT_BUDGET_CHARS * 0.75,
  );
  const edgeLines = withinBudget(edges, CONTEXT_BUDGET_CHARS * 0.25);

  const prompt = [
    ...(focus
      ? [
          `Assignment: extract only ${focus.types.join(", ")} nodes and their supporting changes.`,
          focus.topic
            ? `Only consider this topic (data): ${JSON.stringify(focus.topic)}. Use its existing alias. Never create another topic.`
            : "Identify broad theme candidates. Return add_node for each topic with verbatim evidence, even when reusing an existing title. Do not create other items.",
          "",
        ]
      : []),
    "People:",
    ...people,
    "",
    ...(earlierLines.length > 0
      ? ["Earlier turns (context for replies; do not extract these again):", ...earlierLines, ""]
      : []),
    "New turns (extract these, using earlier turns to understand replies):",
    ...turnLines,
    "",
    CONTEXT_RULES,
    "Topics already in the graph (reuse one whenever it fits):",
    ...orNone(topicLines),
    "",
    "Items already in the graph:",
    ...orNone(items),
    "",
    "Edges among them:",
    ...orNone(edgeLines),
    ...(removed.length > 0
      ? ["", "Removed by a person, never add again:", ...describeRemoved(removed)]
      : []),
  ].join("\n");

  return { prompt, labels };
}
