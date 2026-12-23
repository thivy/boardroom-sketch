import {
  outcomeOf,
  type GraphStore,
  type MeetingGraph,
  type NodeType,
  type Outcome,
  type StructuredModel,
  type TranscriptStore,
} from "@app/contracts";
import { accountProblem } from "../../shared/server/account-problem";
import { errorMessage, json, readJson, rejectNonJson } from "../../shared/server/http";
import { EXTRACT_INSTRUCTIONS, EXTRACT_SCHEMA, extractContext } from "./extract";
import { planChanges } from "./plan";
import type { Turn } from "./turns";

const PREVIEW_TIMEOUT_MS = 60_000;
const MAX_TEXT = 600;
const NUDGE_TAIL_CHARS = 3_000;

export type PreviewItem = {
  type: NodeType;
  status: string;
  outcome: Outcome;
  title: string;
  /** The words of the sentence it came from. */
  quote: string;
  topic: string | null;
};

const EMPTY: MeetingGraph = { graphId: 0, occurrenceId: 0, nodes: [], edges: [] };

/**
 * `POST { text }`: what one sentence holds, through the same Extract step a meeting goes through. It is
 * shown and nothing is saved.
 */
export async function previewThought(
  request: Request,
  openModel: () => Promise<StructuredModel>,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<{ text: string }>(request);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return json({ error: "Missing text" }, 400);
  if (text.length > MAX_TEXT) return json({ error: "Try one sentence at a time" }, 413);

  const turn: Turn = {
    id: "1:said",
    sessionId: 1,
    speakerId: "local:me",
    speaker: "You",
    lines: [{ id: "said", text }],
    startedAt: 0,
    endedAt: 0,
  };
  try {
    const context = extractContext([turn], EMPTY, []);
    const model = await openModel();
    const answer = await model.complete(
      {
        instructions: EXTRACT_INSTRUCTIONS,
        prompt: context.prompt,
        schema: EXTRACT_SCHEMA,
        effort: "low",
      },
      AbortSignal.any([request.signal, AbortSignal.timeout(PREVIEW_TIMEOUT_MS)]),
    );
    const { commands } = planChanges(answer.value, { graph: EMPTY, labels: context.labels });
    const created = commands.flatMap((command) =>
      command.kind === "create_node" ? [command] : [],
    );
    const titles = new Map(created.map((command) => [command.ref, command.input.title]));
    const items = created
      .filter(({ input }) => input.type !== "topic" && input.type !== "entity")
      .map(({ input }): PreviewItem => {
        const status = input.status ?? "open";
        return {
          type: input.type,
          status,
          outcome: outcomeOf(status),
          title: input.title,
          quote: input.evidence[0].quote,
          topic: titles.get(input.topicId ?? "") ?? null,
        };
      });
    return json({ items });
  } catch (error) {
    return (
      accountProblem(error) ??
      json({ error: errorMessage(error, "Copilot could not be reached") }, 502)
    );
  }
}

const NUDGE_INSTRUCTIONS = `Somebody is thinking an idea through out loud, alone, and has paused. Ask the one short question that would help them most right now: something concrete they have not said yet, such as who it is for, what happens first, or what would make it fail. At most twelve words, in plain language, about their idea in their own words. No praise, no advice, no preamble. Answer with JSON only.`;

const NUDGE_SCHEMA = {
  type: "object",
  properties: { question: { type: "string" } },
  required: ["question"],
  additionalProperties: false,
};

/** `POST { occurrenceId, asked? }`: one useful question for somebody thinking aloud. It is never saved. */
export async function nudgeThought(
  request: Request,
  deps: {
    graph: GraphStore;
    transcripts: TranscriptStore;
    openModel: () => Promise<StructuredModel>;
    enabled: () => boolean;
  },
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { occurrenceId, asked } = await readJson<{ occurrenceId: number; asked: string[] }>(
    request,
  );
  if (!Number.isInteger(occurrenceId)) return json({ error: "Missing occurrenceId" }, 400);
  // The question needs the words, so it follows the same consent as the live graph.
  if (!deps.enabled()) return json({ question: null });
  const transcript = await deps.transcripts.getOccurrence(occurrenceId!);
  const said = transcript?.captions.map((caption) => caption.text).join("\n") ?? "";
  if (!said) return json({ question: null });
  try {
    const model = await deps.openModel();
    const answer = await model.complete(
      {
        instructions: NUDGE_INSTRUCTIONS,
        prompt: [
          "What they have said:",
          said.slice(-NUDGE_TAIL_CHARS),
          "",
          "Questions already asked, do not repeat them:",
          ...(Array.isArray(asked) && asked.length > 0 ? asked.slice(-8).map(String) : ["(none)"]),
        ].join("\n"),
        schema: NUDGE_SCHEMA,
        effort: "low",
      },
      AbortSignal.any([request.signal, AbortSignal.timeout(PREVIEW_TIMEOUT_MS)]),
    );
    const question = (answer.value as { question?: unknown }).question;
    return json({ question: typeof question === "string" ? question.trim() || null : null });
  } catch (error) {
    return (
      accountProblem(error) ??
      json({ error: errorMessage(error, "Copilot could not be reached") }, 502)
    );
  }
}
