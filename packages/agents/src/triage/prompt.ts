import type { GraphQuote, MeetingGraph, Turn } from "@app/contracts";
import {
  CONTEXT_RULES,
  createAliases,
  isOpenThread,
  meetingContext,
  withinBudget,
} from "@app/agents/shared/context";
const renderTurn = (turn: Turn) =>
  `${turn.speaker || "Someone"}: ${turn.lines.map((line) => line.text.trim()).join(" ")}`;

/** The prompt for one turn: what was said just before it, the threads still open, then the turn. */
export function prepare({
  turn,
  earlier,
  graph,
  quotes,
}: {
  turn: Turn;
  earlier: Turn[];
  graph: MeetingGraph;
  quotes: readonly GraphQuote[];
}) {
  const aliases = createAliases();
  const spoken = [...earlier, turn]
    .flatMap((item) => item.lines.map((line) => line.text))
    .join(" ");
  const { priority, describe } = meetingContext(graph, spoken, quotes);
  const open = priority.filter(isOpenThread);
  const threads = open.map((node) => `${aliases.of(node.id)} ${describe(node)}`);
  const background = withinBudget(
    priority.filter((node) => !isOpenThread(node)).map((node) => describe(node)),
    1_500,
  );
  const prompt = [
    CONTEXT_RULES,
    ...(background.length ? ["Meeting context (not open threads):", ...background, ""] : []),
    "Open threads:",
    threads.length > 0 ? threads.join("\n") : "(none)",
    "",
    "Earlier turns:",
    earlier.length > 0 ? earlier.map(renderTurn).join("\n") : "(none)",
    "",
    "New turn:",
    renderTurn(turn),
  ].join("\n");
  return { prompt, aliases, threadIds: open.map((node) => aliases.of(node.id)) };
}
