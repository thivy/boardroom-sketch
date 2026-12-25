import {
  type GraphQuote,
  type MeetingGraph,
  type PersonRef,
  type RemovedNode,
} from "@app/contracts";
import {
  CONTEXT_RULES,
  createAliases,
  graphContext,
  meetingContext,
  withinBudget,
  type Aliases,
} from "./context";
import type { Turn } from "./turns";

/** About 2,500 tokens of graph context: what the model may link to. */
const CONTEXT_BUDGET_CHARS = 10_000;
const PREVIOUS_TURN_CHARS = 6_000;

export type LabelledLine = {
  sessionId: number;
  captionId: string;
  text: string;
  speaker: PersonRef;
};

export type Labels = {
  /** Caption lines by label (`c1`...). */
  lines: Map<string, LabelledLine>;
  /** People by label (`s1`...). */
  people: Map<string, PersonRef>;
  aliases: Aliases;
};

export type ExtractContext = {
  prompt: string;
  labels: Labels;
};

/** The turns as a prompt lists them, with a label on every line and person. */
export function labelTurns(turns: Turn[], aliases: Aliases) {
  const labels: Labels = { lines: new Map(), people: new Map(), aliases };
  const known = new Map<string, string>();
  const text = turns.flatMap((turn) => {
    const person = { speakerId: turn.speakerId, speaker: turn.speaker };
    const key = turn.speakerId || `name:${turn.speaker}`;
    if (!known.has(key)) {
      const label = `s${known.size + 1}`;
      known.set(key, label);
      labels.people.set(label, person);
    }
    return turn.lines.map((line) => {
      const label = `c${labels.lines.size + 1}`;
      labels.lines.set(label, {
        sessionId: turn.sessionId,
        captionId: line.id,
        text: line.text,
        speaker: person,
      });
      return `[${label}] ${turn.speaker || "Someone"}: ${line.text.trim()}`;
    });
  });
  const people = [...labels.people].map(
    ([label, person]) => `${label} ${person.speaker || "Someone"}`,
  );
  return { labels, text, people };
}

export const orNone = (lines: string[]) => (lines.length > 0 ? lines : ["(none)"]);

export const describeRemoved = (removed: readonly RemovedNode[]) =>
  removed.map((item) => `${item.type} "${item.title}"`);

/** The prompt for a batch of turns, and the labels needed to read the answer. */
export function extractContext(
  turns: Turn[],
  graph: MeetingGraph,
  touches: string[],
  removed: readonly RemovedNode[] = [],
  before: Turn[] = [],
  quotes: readonly GraphQuote[] = [],
): ExtractContext {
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
