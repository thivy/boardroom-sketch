import type { AgentResult } from "@app/agents";
import type { GraphQuote, MeetingGraph } from "@app/contracts";
import type { Aliases } from "./context";
import { CONTEXT_RULES, isOpenThread, meetingContext, withinBudget } from "./context";
import type { Turn } from "./turns";

export type Verdict = AgentResult<"triage">;

export const renderTurn = (turn: Turn) =>
  `${turn.speaker || "Someone"}: ${turn.lines.map((line) => line.text.trim()).join(" ")}`;

/** The prompt for one turn: what was said just before it, the threads still open, then the turn. */
export function triagePrompt(
  turn: Turn,
  earlier: Turn[],
  graph: MeetingGraph,
  aliases: Aliases,
  quotes: readonly GraphQuote[],
): string {
  const spoken = [...earlier, turn]
    .flatMap((item) => item.lines.map((line) => line.text))
    .join(" ");
  const { priority, describe } = meetingContext(graph, spoken, quotes);
  const threads = priority
    .filter(isOpenThread)
    .map((node) => `${aliases.of(node.id)} ${describe(node)}`);
  const background = withinBudget(
    priority.filter((node) => !isOpenThread(node)).map((node) => describe(node)),
    1_500,
  );
  return [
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
}

/** Only open threads shown to Triage can be touched. */
export function parseVerdict(value: Verdict, aliases: Aliases): Verdict {
  return {
    ...value,
    touches: value.touches
      .map((alias) => aliases.resolve(alias))
      .filter((id): id is string => id !== undefined),
  };
}

/**
 * The rules the code holds Triage to, whatever the model said: a reply to a question, or a turn that
 * touches an open thread, is never skipped. Returns the verdict and what was changed.
 */
export function holdToRules(
  verdict: Verdict,
  previous: Turn | undefined,
): { verdict: Verdict; overridden?: string } {
  if (verdict.route !== "skip") return { verdict };
  if (verdict.touches.length > 0) {
    return { verdict: { ...verdict, route: "batch" }, overridden: "skip touches an open thread" };
  }
  if (previous && renderTurn(previous).trimEnd().endsWith("?")) {
    return { verdict: { ...verdict, route: "batch" }, overridden: "skip replies to a question" };
  }
  return { verdict };
}
