import {
  GraphRuleError,
  type GraphQuote,
  type MeetingGraph,
  type RemovedNode,
} from "@app/contracts";
import { CONTEXT_RULES, createAliases, graphContext, meetingContext } from "./context";
import {
  STATUS_RULES,
  TOPIC_RULES,
  changesSchema,
  describeRemoved,
  labelTurns,
  orNone,
  vocabulary,
  type Labels,
} from "./extract";
import { applyPlan, type ExtractionDeps, type ExtractionResult } from "./extraction";
import type { Turn } from "./turns";

/** How long a look across the whole graph may take. */
export const REVIEW_TIMEOUT_MS = 180_000;
/** About 30,000 tokens of transcript. A longer meeting keeps its quoted lines and its last part. */
const TRANSCRIPT_BUDGET_CHARS = 120_000;
const GRAPH_BUDGET_CHARS = 40_000;

const SHARED = `You never create facts: everything you report was said by somebody, and you quote it. Each change has "op" and "evidence", a list of {line, quote}: the line label (such as c3) and the speaker's own words from that one line, word for word and in order, at least three words. A change whose quote is not on that line is thrown away.

${vocabulary()}

The changes you can make:
- add_edge: edgeType, from, to, because (one short sentence saying why they are linked).
- set_status: target, status, because.
- link_person: target, person (such as s1), role.
- set_topic: target, topic. Puts an item under a topic. It needs no evidence; give an empty list.
- merge: keep, drop, because. Two items of the same type that say the same thing. It needs no evidence; give an empty list.
- add_node: ref (such as "$a"), nodeType, title, status, topic, due. Only for something important that is missing.

${STATUS_RULES}

Refer to items by alias (n1, n2...) and to people by label. Leave alone anything marked "(set by a person)". Never put back something listed as removed by a person. Answer with JSON only.`;

const CONNECT_INSTRUCTIONS = `You look across the graph of a live meeting for what was missed when each part was read by itself. Look for:
- an answer to a question that is still open, an objection to a proposal or decision, a task somebody has since taken on or finished, a decision that has been taken back;
- links between items: what supports, blocks, mitigates, challenges, answers or depends on what;
- items without a topic that belong under one, and two items that say the same thing.
Report only what is clear from the words. An empty list is a good answer.

${SHARED}`;

const WRAP_UP_INSTRUCTIONS = `A meeting has ended. You read all of it once, next to the graph that was built while it went on, and leave the graph as an honest record. In this order:
1. Settle statuses. For every decision, action, proposal and question, ask what the meeting left it as. A decision that people agreed to is decided. An action somebody took on has that owner and is committed. A question that was answered is answered. Something nobody settled stays as it is: do not tidy it up.
2. Give every item a topic, and merge items that say the same thing.
3. Add a decision, action, question or risk that matters and is missing. Do not add minor points.
4. Link what clearly belongs together.
Then write "summary": two or three plain sentences for somebody who was not there, on what the meeting came to. Name the decisions and what is still open. No praise, no filler, nothing about how people behaved or felt, and never who talked most.

${TOPIC_RULES}

${SHARED}`;

const KINDS = ["add_edge", "set_status", "link_person", "set_topic", "merge", "add_node"] as const;
const CONNECT_SCHEMA = changesSchema(KINDS);
const WRAP_UP_SCHEMA = changesSchema(KINDS, { summary: { type: "string" } });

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
  const answer = await model.complete(
    {
      instructions: wrapUp ? WRAP_UP_INSTRUCTIONS : CONNECT_INSTRUCTIONS,
      prompt: context.prompt,
      schema: wrapUp ? WRAP_UP_SCHEMA : CONNECT_SCHEMA,
      effort: "medium",
    },
    signal,
  );

  const result = await applyPlan(deps, answer.value, context.labels, current, removed, {
    infersLinks: true,
  });
  const summary = (answer.value as { summary?: unknown } | null)?.summary;
  const text = wrapUp && typeof summary === "string" ? summary.trim() : "";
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
