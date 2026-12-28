import { accountKey } from "@app/contracts";
import { accountProblem } from "@app/features/shared/server/account-problem";
import { idParam, json, readJson, rejectNonJson } from "@app/features/shared/server/http";
import { answerStream } from "@app/features/chat/server/answer-stream";
import type { ConversationDeps, Conversations } from "@app/features/chat/server/conversations";

const MAX_MESSAGE = 20_000;

/** `GET ?occurrence=<id>`: what was asked and answered about an occurrence, as the account in use. */
export async function listMessages(request: Request, deps: ConversationDeps): Promise<Response> {
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);
  try {
    const account = await deps.account.require();
    return json({
      account: account.login,
      identity: accountKey(account),
      model: deps.askModel(account, occurrenceId),
      messages: await deps.chats.list(occurrenceId, accountKey(account)),
    });
  } catch (error) {
    const problem = accountProblem(error);
    if (problem) return problem;
    throw error;
  }
}

/** `POST { occurrenceId, message }`: asks a question and streams the answer as server-sent events. */
export async function sendMessage(
  request: Request,
  conversations: Conversations,
  { chats }: ConversationDeps,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<{
    message: string;
    occurrenceId: number;
    choice: "new" | "continue";
    model: string | null;
    identity: string;
  }>(request);
  if (body.choice !== undefined && body.choice !== "new" && body.choice !== "continue")
    return json({ error: "Invalid chat choice" }, 400);
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return json({ error: "Missing message" }, 400);
  if (message.length > MAX_MESSAGE) return json({ error: "That message is too long" }, 413);
  if (!Number.isInteger(body.occurrenceId)) return json({ error: "Missing occurrenceId" }, 400);

  try {
    const opened = await conversations.open(
      body.occurrenceId!,
      body.choice,
      body.model,
      body.identity,
    );
    if ("error" in opened) return json({ error: opened.error }, opened.status);
    const { conversation } = opened;
    const { occurrenceId, model, thread } = conversation;
    const account = accountKey(conversation.account);
    await chats.add(occurrenceId, account, {
      role: "user",
      text: message,
      at: Date.now(),
      model,
      thread,
    });
    return answerStream(conversation, message, request.signal, (text) => {
      void chats
        .add(occurrenceId, account, { role: "assistant", text, at: Date.now(), model, thread })
        .catch(() => {});
    });
  } catch (error) {
    const problem = accountProblem(error);
    if (problem) return problem;
    throw error;
  }
}

/** `DELETE ?occurrence=<id>`: forgets the conversation of the account in use. */
export async function clearMessages(
  request: Request,
  conversations: Conversations,
  { account }: ConversationDeps,
): Promise<Response> {
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);
  try {
    await conversations.forget(occurrenceId, await account.require());
    return json({});
  } catch (error) {
    const problem = accountProblem(error);
    if (problem) return problem;
    throw error;
  }
}
