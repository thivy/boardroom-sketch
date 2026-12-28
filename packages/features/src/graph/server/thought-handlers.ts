import type { OpenAgents } from "@app/agents";
import type { GraphStore, TranscriptStore } from "@app/contracts";
import { accountProblem } from "@app/features/shared/server/account-problem";
import { errorMessage, json, readJson, rejectNonJson } from "@app/features/shared/server/http";

/** `POST { occurrenceId, asked? }`: one useful question for somebody thinking aloud. It is never saved. */
export async function nudgeThought(
  request: Request,
  deps: {
    graph: GraphStore;
    transcripts: TranscriptStore;
    openAgents: (occurrenceId: number) => ReturnType<OpenAgents<"nudge">>;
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
    const agents = await deps.openAgents(occurrenceId!);
    const answer = await agents.nudge(
      { said, asked: Array.isArray(asked) ? asked.map(String) : [] },
      request.signal,
    );
    return json({ question: answer.value.question.trim() || null });
  } catch (error) {
    return (
      accountProblem(error) ??
      json({ error: errorMessage(error, "Copilot could not be reached") }, 502)
    );
  }
}
