import type { Agents } from "@app/agents";
import {
  accountKey,
  chatKey,
  type AccountRef,
  type ActiveAccount,
  type ChatSession,
  type ChatStore,
  type ForgetChatSession,
  type TranscriptStore,
} from "@app/contracts";

const MAX_CONVERSATIONS = 20;
const IDLE_MS = 30 * 60_000;
const SWEEP_MS = 5 * 60_000;

export type Conversation = {
  occurrenceId: number;
  account: AccountRef;
  model: string | null;
  effort?: string;
  thread: string | null;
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
  agentsFor: (account: AccountRef, id: number, previousAsk?: string | null) => Pick<Agents, "ask">;
  askModel: (account: AccountRef, id: number) => string | null;
  askEffort: (account: AccountRef, id: number) => string | undefined;
  forgetAsk: ForgetChatSession;
  chats: ChatStore;
  transcripts: TranscriptStore;
};

/**
 * The conversations the server keeps open: at most `MAX_CONVERSATIONS`, the oldest let go when a new
 * one needs room, and any that sits unused for `IDLE_MS` let go too. Each occurrence has one for each
 * account, so changing account starts another and never shows the first to the second.
 */
export function createConversations(deps: ConversationDeps) {
  const { account, agentsFor, forgetAsk, chats, transcripts } = deps;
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
    async open(
      occurrenceId: number,
      choice?: "continue" | "new",
      expected?: string | null,
      identity?: string,
    ): Promise<Opened> {
      const transcript = await transcripts.getOccurrence(occurrenceId);
      if (!transcript) return { status: 404, error: "No such meeting" };
      const who = await account.require();
      if (identity !== undefined && identity !== accountKey(who))
        return { status: 409, error: "Account changed. Reopen Ask before sending." };
      const key = chatKey(occurrenceId, accountKey(who));

      const last = (await chats.list(occurrenceId, accountKey(who))).at(-1);
      const known = conversations.get(key);
      if (known?.busy) return { status: 409, error: "Still answering the last question" };
      const selected = deps.askModel(who, occurrenceId);
      const effort = deps.askEffort(who, occurrenceId);
      const changed = !!last && (last.model ?? null) !== selected;
      if ((expected !== undefined && expected !== selected) || (changed && !choice))
        return {
          status: 409,
          error: "The Ask model changed. Choose how to continue before sending.",
        };
      const continuing = changed && choice === "continue";
      if (continuing && !last.model)
        return { status: 409, error: "The previous model was not recorded. Start a new chat." };
      const model = continuing ? (last.model ?? null) : selected;
      const thread = changed && !continuing ? crypto.randomUUID() : (last?.thread ?? null);
      if (
        known &&
        known.model === model &&
        known.effort === effort &&
        known.thread === thread &&
        known.lines === transcript.captions.length
      )
        return { conversation: known };
      const agents = agentsFor(who, occurrenceId, continuing ? model : undefined);
      if (known) await release(key);

      try {
        const session = await agents.ask(transcript, thread);
        if (conversations.size >= MAX_CONVERSATIONS) {
          const oldest = [...conversations]
            .filter(([, item]) => !item.busy)
            .sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
          if (oldest) await release(oldest[0]);
        }
        const conversation: Conversation = {
          occurrenceId,
          account: who,
          model,
          effort,
          thread,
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
      const threads = only
        ? new Set(
            (await chats.list(occurrenceId, accountKey(only))).map((m) => m.thread).filter(Boolean),
          )
        : new Set<string>();
      const accounts = new Set(await chats.clear(occurrenceId, only && accountKey(only)));
      if (only) accounts.add(accountKey(only));
      for (const [key, item] of conversations) {
        if (item.occurrenceId !== occurrenceId) continue;
        if (only && accountKey(item.account) !== accountKey(only)) continue;
        accounts.add(accountKey(item.account));
        await release(key);
      }
      for (const name of accounts) {
        await forgetAsk(chatKey(occurrenceId, name)).catch(() => {});
        for (const thread of threads) await forgetAsk(chatKey(occurrenceId, name, thread));
      }
    },
  };
}

export type Conversations = ReturnType<typeof createConversations>;
