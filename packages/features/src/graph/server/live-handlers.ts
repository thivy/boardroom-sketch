import type { OpenAgents } from "@app/agents";
import { accountProblem } from "@app/features/shared/server/account-problem";
import { errorMessage, json, readJson, rejectNonJson } from "@app/features/shared/server/http";
import type { LiveGraphSwitch } from "@app/features/graph/server/live-graph-switch";

/** `GET`: whether the graph is built while a meeting is recorded, and whether the person agreed to that. */
export async function liveStatus(liveGraph: LiveGraphSwitch): Promise<Response> {
  return json(await liveGraph.get());
}

/**
 * `PUT { enabled, consent? }`: turns it on or off. The first time on needs `consent: true`. An account
 * that is missing or has no Copilot is said now, not half a minute into a meeting.
 */
export async function liveUpdate(
  request: Request,
  liveGraph: LiveGraphSwitch,
  openAgents: OpenAgents<"nudge">,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<{ enabled: unknown; consent: unknown }>(request);
  if (typeof body.enabled !== "boolean") return json({ error: "Missing enabled" }, 400);
  if (body.enabled) {
    try {
      await openAgents();
    } catch (error) {
      return (
        accountProblem(error) ??
        json({ error: errorMessage(error, "Copilot could not be reached") }, 502)
      );
    }
  }
  const choice = await liveGraph.set(body.enabled, body.consent === true);
  if (body.enabled && !choice.consented) {
    return json({ error: "The live graph needs your consent first", code: "consent" }, 409);
  }
  return json(choice);
}
