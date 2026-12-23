import type { AccountRef } from "./accounts";

export type ChatEvent =
  /** A piece of the answer, to append to what was received so far. */
  { type: "delta"; text: string } | { type: "error"; message: string };

export type ChatSessionOptions = {
  /** Whose Copilot answers. */
  account: AccountRef;
  /** What the assistant is told before the first question: its role and any background, such as a transcript. */
  instructions?: string;
  /** The model id. Omitted, the runtime picks one. */
  model?: string;
  /**
   * How hard the model thinks before answering (`low`, `medium`, `high`...). Applies when the session is
   * created and again when it is resumed. Omitted, the model's own default applies.
   */
  effort?: string;
  /**
   * A stable identity for the conversation. Creating a session with a key that was used before resumes
   * that conversation, earlier turns included.
   */
  key?: string;
};

/** One conversation. It remembers earlier turns, so each `send` is a follow-up. */
export interface ChatSession {
  /** Sends a message and streams the answer; the events end when the answer is complete or `signal` aborts. */
  send(prompt: string, signal: AbortSignal): AsyncIterable<ChatEvent>;

  /** Releases the conversation. */
  close(): Promise<void>;
}

/** Starts a conversation, or resumes the one that `options.key` names. */
export type CreateChatSession = (options: ChatSessionOptions) => Promise<ChatSession>;

/** Deletes everything the assistant remembers of the conversation a key names. */
export type ForgetChatSession = (key: string) => Promise<void>;

export type StoredChatMessage = {
  id: number;
  role: "user" | "assistant";
  text: string;
  at: number;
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
export const chatKey = (occurrenceId: number, account: string) =>
  `occurrence:${occurrenceId}:${account}`;
