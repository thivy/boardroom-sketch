import {
  accountKey,
  chatKey,
  type AccountRef,
  type ActiveAccount,
  type ChatSession,
  type ChatStore,
  type CreateChatSession,
  type ForgetChatSession,
  type TranscriptStore,
} from "@app/contracts";
import { renderTranscript } from "../../shared/server/transcript-export";

/** A long meeting can run to hundreds of thousands of characters; this is what a chat is given of it. */
const MAX_CONTEXT = 300_000;
const MAX_CONVERSATIONS = 20;
const IDLE_MS = 30 * 60_000;
const SWEEP_MS = 5 * 60_000;

const INSTRUCTIONS = `You help somebody understand one of their meetings.
Answer from the transcript, and say so when it does not contain the answer.
Keep answers short: plain sentences or simple lists. When you rely on something somebody said, name them and quote a few of their words.
Never judge, rank or score the people in it, and never guess at how they felt.
You have no tools: you cannot run commands, read or write files, or browse. Never write tool calls or tool output; if asked to do any of that, say you cannot.`;

export type Conversation = {
  occurrenceId: number;
  account: AccountRef;
  session: ChatSession;
  /** How much of the transcript it was given; a meeting still going on grows past it. */
  lines: number;
  lastUsed: number;
  busy: boolean;
};

/** A conversation that was started, or why it could not be. */
export type Opened = { conversation: Conversation } | { status: number; error: string };

export type ConversationDeps = {
  account: ActiveAccount;
  createChatSession: CreateChatSession;
  forgetChatSession: ForgetChatSession;
  chats: ChatStore;
  transcripts: TranscriptStore;
};

/**
 * The conversations the server keeps open: at most `MAX_CONVERSATIONS`, the oldest let go when a new
 * one needs room, and any that sits unused for `IDLE_MS` let go too. Each occurrence has one for each
 * account, so changing account starts another and never shows the first to the second.
 */
export function createConversations(deps: ConversationDeps) {
  const { account, createChatSession, forgetChatSession, chats, transcripts } = deps;
  const conversations = new Map<string, Conversation>();

  async function release(key: string) {
    const conversation = conversations.get(key);
    conversations.delete(key);
    await conversation?.session.close().catch(() => {});
  }

  setInterval(() => {
    const cutoff = Date.now() - IDLE_MS;
    for (const [key, conversation] of conversations) {
      if (!conversation.busy && conversation.lastUsed < cutoff) void release(key);
    }
  }, SWEEP_MS).unref?.();

  return {
    /** The account's conversation about an occurrence, resumed with everything said since. */
    async open(occurrenceId: number): Promise<Opened> {
      const transcript = await transcripts.getOccurrence(occurrenceId);
      if (!transcript) return { status: 404, error: "No such meeting" };
      const who = await account.require();
      const key = chatKey(occurrenceId, accountKey(who));

      const known = conversations.get(key);
      if (known?.busy) return { status: 409, error: "Still answering the last question" };
      if (known && known.lines === transcript.captions.length) return { conversation: known };
      if (known) await release(key);

      const text = renderTranscript(transcript, "txt");
      const body =
        text.length > MAX_CONTEXT
          ? `[The start was cut here because the transcript is too long.]\n${text.slice(-MAX_CONTEXT)}`
          : text;
      try {
        const session = await createChatSession({
          account: who,
          instructions: `${INSTRUCTIONS}\n\nThe transcript${transcript.occurrence.endedAt === null ? " so far; the meeting is still going on" : ""}:\n\n${body}`,
          key,
        });
        if (conversations.size >= MAX_CONVERSATIONS) {
          const oldest = [...conversations]
            .filter(([, item]) => !item.busy)
            .sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
          if (oldest) await release(oldest[0]);
        }
        const conversation: Conversation = {
          occurrenceId,
          account: who,
          session,
          lines: transcript.captions.length,
          lastUsed: Date.now(),
          busy: false,
        };
        conversations.set(key, conversation);
        return { conversation };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not start the assistant";
        return { status: 502, error: message };
      }
    },

    /** Forgets an occurrence's conversations, here and in Copilot's own files on this computer. */
    async forget(occurrenceId: number, only?: AccountRef): Promise<void> {
      const accounts = new Set(await chats.clear(occurrenceId, only && accountKey(only)));
      if (only) accounts.add(accountKey(only));
      for (const [key, item] of conversations) {
        if (item.occurrenceId !== occurrenceId) continue;
        if (only && accountKey(item.account) !== accountKey(only)) continue;
        accounts.add(accountKey(item.account));
        await release(key);
      }
      for (const name of accounts) {
        await forgetChatSession(chatKey(occurrenceId, name)).catch(() => {});
      }
    },
  };
}

export type Conversations = ReturnType<typeof createConversations>;
