export type ChatEvent =
  /** A piece of the answer, to append to what was received so far. */
  { type: "delta"; text: string } | { type: "error"; message: string };

/** One conversation. It remembers earlier turns, so each `send` is a follow-up. */
export interface ChatSession {
  /** Sends a message and streams the answer; the events end when the answer is complete or `signal` aborts. */
  send(prompt: string, signal: AbortSignal): AsyncIterable<ChatEvent>;

  /** Releases the conversation. */
  close(): Promise<void>;
}

/** Deletes everything the assistant remembers of the conversation a key names. */
export type ForgetChatSession = (key: string) => Promise<void>;

export type StoredChatMessage = {
  id: number;
  role: "user" | "assistant";
  text: string;
  at: number;
  model?: string | null;
  thread?: string | null;
};

/** What was said in each occurrence's chat, one conversation per account. */
export interface ChatStore {
  list(occurrenceId: number, account: string): Promise<StoredChatMessage[]>;
  add(
    occurrenceId: number,
    account: string,
    message: Omit<StoredChatMessage, "id">,
  ): Promise<StoredChatMessage>;
  /** Removes the messages and returns the accounts that had a conversation. */
  clear(occurrenceId: number, account?: string): Promise<string[]>;
}

/** The conversation's identity: work and personal accounts never share one. */
export const chatKey = (occurrenceId: number, account: string, thread?: string | null) =>
  `occurrence:${occurrenceId}:${account}${thread ? `:${thread}` : ""}`;
