import { accountProblem } from "@app/features/shared/server/account-problem";
import { idParam, json, readJson, rejectNonJson } from "@app/features/shared/server/http";
import { BuildError, type GraphBuilder } from "@app/features/graph/server/build";

/** `GET ?occurrence=<id>`: where building its graph is, or what building one would take. */
export async function buildStatus(request: Request, builder: GraphBuilder): Promise<Response> {
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);
  return json(await builder.status(occurrenceId));
}

/** `POST { occurrenceId }`: reads a saved meeting into a new version of its graph. The old one stays in use until then. */
export async function buildStart(request: Request, builder: GraphBuilder): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { occurrenceId } = await readJson<{ occurrenceId: number }>(request);
  if (!Number.isInteger(occurrenceId)) return json({ error: "Missing occurrenceId" }, 400);
  try {
    return json(await builder.start(occurrenceId!), 202);
  } catch (error) {
    if (error instanceof BuildError) {
      return json({ error: error.message, code: error.code }, error.status);
    }
    const problem = accountProblem(error);
    if (problem) return problem;
    throw error;
  }
}

/** `DELETE ?occurrence=<id>`: stops a running build; the version before it stays in use. */
export function buildCancel(request: Request, builder: GraphBuilder): Response {
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);
  return builder.cancel(occurrenceId) ? json({}) : json({ error: "No build is running" }, 404);
}
