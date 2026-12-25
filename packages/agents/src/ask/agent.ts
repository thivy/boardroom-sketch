import {
  accountKey,
  chatKey,
  transcriptText,
  type AccountRef,
  type OccurrenceTranscript,
} from "@app/contracts";
import { copilotClient } from "../copilot/runtime";
import { sessionSettings } from "../copilot/session-settings";
import { sessionIdOf, wrap } from "./session";
import { instructions } from "./instructions";

/** A long meeting can run to hundreds of thousands of characters; this is what a chat is given of it. */
const MAX_CONTEXT = 300_000;
export async function ask(account: AccountRef, transcript: OccurrenceTranscript) {
  const live = transcript.occurrence.endedAt === null;
  const text = transcriptText(transcript);
  const body =
    text.length > MAX_CONTEXT
      ? `[The start was cut here because the transcript is too long.]\n${text.slice(-MAX_CONTEXT)}`
      : text;
  const client = await copilotClient();
  const sessionId = sessionIdOf(chatKey(transcript.occurrence.id, accountKey(account)));
  const config = {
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
