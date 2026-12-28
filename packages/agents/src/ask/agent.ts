import { accountKey, chatKey, transcriptText, type OccurrenceTranscript } from "@app/contracts";
import { copilotClient, modelsOf } from "@app/agents/copilot/runtime";
import { selectedModel, type AgentAccount } from "@app/agents/copilot/model";
import { sessionSettings } from "@app/agents/copilot/session-settings";
import { sessionIdOf, wrap } from "@app/agents/ask/session";
import { instructions } from "@app/agents/ask/instructions";

/** A long meeting can run to hundreds of thousands of characters; this is what a chat is given of it. */
const MAX_CONTEXT = 300_000;
export async function ask(
  account: AgentAccount,
  transcript: OccurrenceTranscript,
  thread?: string | null,
) {
  const live = transcript.occurrence.endedAt === null;
  const text = transcriptText(transcript);
  const body =
    text.length > MAX_CONTEXT
      ? `[The start was cut here because the transcript is too long.]\n${text.slice(-MAX_CONTEXT)}`
      : text;
  const client = await copilotClient();
  const sessionId = sessionIdOf(chatKey(transcript.occurrence.id, accountKey(account), thread));
  const model = account.model ? selectedModel(await modelsOf(account), [], account) : undefined;
  const config = {
    model,
    ...(await sessionSettings(account)),
    events: { streaming: true },
    systemMessage: {
      mode: "append" as const,
      content: `${instructions}\n\nThe transcript${live ? " so far; the meeting is still going on" : ""}:\n\n${body}`,
    },
  };
  const session = (await client.getSessionMetadata(sessionId))
    ? await client.resumeSession(sessionId, config)
    : await client.createSession({ ...config, sessionId });
  return wrap(session);
}
