import { agents } from "@app/agents";
import type { GraphStore, StructuredModel, TranscriptStore } from "@app/contracts";
import { accountProblem } from "../../shared/server/account-problem";
import { errorMessage, json, readJson, rejectNonJson } from "../../shared/server/http";

const NUDGE_TIMEOUT_MS = 60_000;
const NUDGE_TAIL_CHARS = 3_000;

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
    const answer = await agents.nudge.run(
      model,
      {
        prompt: [
          "What they have said:",
          said.slice(-NUDGE_TAIL_CHARS),
          "",
          "Questions already asked, do not repeat them:",
          ...(Array.isArray(asked) && asked.length > 0 ? asked.slice(-8).map(String) : ["(none)"]),
        ].join("\n"),
      },
      AbortSignal.any([request.signal, AbortSignal.timeout(NUDGE_TIMEOUT_MS)]),
    );
    return json({ question: answer.value.question.trim() || null });
  } catch (error) {
    return (
      accountProblem(error) ??
      json({ error: errorMessage(error, "Copilot could not be reached") }, 502)
    );
  }
}
