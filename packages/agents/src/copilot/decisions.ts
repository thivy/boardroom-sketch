import { AccountError } from "@app/contracts";
import type { DecisionsAskRequest, DecisionsAskResult } from "@microsoft/copilot-sdk";
import type { AgentAccount } from "@app/agents/copilot/model";
import { asAccount, copilotClient } from "@app/agents/copilot/runtime";

type Question = { name: string; instructions: string };

/** No result means no request was sent. An inconclusive attempt still counts against the budget. */
export async function decide(
  account: AgentAccount,
  text: string,
  questions: Question[],
  signal?: AbortSignal,
  beforeSend?: () => void,
) {
  const model = account.decision;
  if (!model || !questions.length || questions.length > model.limits.maxQuestions) return;
  const request: DecisionsAskRequest = {
    model: model.id,
    context: { kind: "text", text },
    questions: questions.map((q) => ({ ...q, kind: "boolean" })),
    timeoutMs: 3000,
  };
  if (Buffer.byteLength(JSON.stringify(request)) > model.limits.maxRequestBytes) return;
  signal?.throwIfAborted();
  const client = await copilotClient();
  const { token } = await asAccount(account);
  signal?.throwIfAborted();
  if (!token) throw new AccountError("missing", "Check the selected Copilot account.");
  beforeSend?.();
  let reply: DecisionsAskResult;
  try {
    reply = await client.rpc.decisions.ask({ ...request, gitHubToken: token });
  } catch (error) {
    signal?.throwIfAborted();
    const data = error instanceof Error && "data" in error ? error.data : undefined;
    const kind = data && typeof data === "object" && "kind" in data ? data.kind : undefined;
    if (kind === "unauthenticated")
      throw new AccountError("expired", "Check the selected Copilot account and try again.");
    if (typeof kind !== "string") throw error;
    console.warn(`Copilot decision request failed: ${kind}`);
    return { model: model.id, probabilities: undefined };
  }
  signal?.throwIfAborted();
  if (reply.model !== model.id || reply.answers.length !== questions.length) {
    console.warn("Copilot returned an unexpected decision model or answer count");
    return { model: model.id, probabilities: undefined };
  }
  const probabilities: number[] = [];
  for (const [i, question] of questions.entries()) {
    const answer = reply.answers[i];
    if (
      answer?.name !== question.name ||
      answer.kind !== "boolean" ||
      !Number.isFinite(answer.probability) ||
      answer.probability < 0 ||
      answer.probability > 1
    ) {
      console.warn("Copilot decision request returned a refused or invalid answer");
      return { model: reply.model, probabilities: undefined };
    }
    probabilities.push(answer.probability);
  }
  return { model: reply.model, probabilities };
}
