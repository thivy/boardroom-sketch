import type { StoredChatMessage } from "@app/contracts";
import type { QueryClient } from "@tanstack/react-query";
import { askForAccount } from "@app/features/shared/client/account-need";
import { errorFrom, request } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";

export type ChatView = {
  account: string;
  identity: string;
  model: string | null;
  messages: StoredChatMessage[];
};

/** A question on its way: what was asked, and as much of the answer as has arrived. */
type Asking = { occurrenceId: number; question: string; answer: string; failed?: string };

const chat = createStore(
  { asking: undefined as Asking | undefined, busy: false, draft: "" },
  // The panel was closed: stop listening. What was answered so far is kept by the server.
  { onUnused: () => stopChat() },
);

export const useChatStore = chat.useStore;
export const chatKeyOf = (occurrenceId: number) => ["chat", occurrenceId];
export const setChatDraft = (draft: string) => chat.set({ draft });

let abort: AbortController | undefined;

const EVENT_LINE = /^event: (.*)$/m;
const DATA_LINE = /^data: (.*)$/m;

/** Splits server-sent events out of a text stream; `rest` is the unfinished tail to carry over. */
function parseFrames(buffer: string) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const frames = parts.flatMap((part) => {
    const event = EVENT_LINE.exec(part)?.[1];
    const data = DATA_LINE.exec(part)?.[1];
    return event && data !== undefined ? [{ event, data }] : [];
  });
  return { frames, rest };
}

const answer = (change: (asking: Asking) => Partial<Asking>) =>
  chat.set((state) =>
    state.asking ? { asking: { ...state.asking, ...change(state.asking) } } : {},
  );

/** Asks about a meeting and fills in the answer as it streams. Does nothing while one is coming. */
export async function ask(
  queryClient: QueryClient,
  occurrenceId: number,
  text: string,
  choice?: "new" | "continue",
) {
  const question = text.trim();
  if (!question || chat.get().busy) return;
  chat.set({ asking: { occurrenceId, question, answer: "" }, busy: true, draft: "" });
  const controller = new AbortController();
  abort = controller;
  try {
    const view = queryClient.getQueryData<ChatView>(chatKeyOf(occurrenceId));
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: question,
        occurrenceId,
        choice,
        model: view?.model,
        identity: view?.identity,
      }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      const error = await errorFrom(response);
      if (error.code === "account") {
        chat.set({ asking: undefined, draft: question });
        askForAccount(() => void ask(queryClient, occurrenceId, question));
        return;
      }
      if (error.status === 409) {
        chat.set({ draft: question });
        await queryClient.invalidateQueries({ queryKey: chatKeyOf(occurrenceId) });
      }
      throw error;
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const parsed = parseFrames(buffer + value);
      buffer = parsed.rest;
      for (const { event, data } of parsed.frames) {
        const payload = JSON.parse(data) as { text?: string; message?: string };
        if (event === "delta") answer((now) => ({ answer: now.answer + (payload.text ?? "") }));
        if (event === "error") answer(() => ({ failed: payload.message ?? "That did not work" }));
      }
    }
    if (chat.get().asking?.failed) return;
    await queryClient.invalidateQueries({ queryKey: chatKeyOf(occurrenceId) });
    chat.set({ asking: undefined });
  } catch (error) {
    if (controller.signal.aborted) {
      await queryClient.invalidateQueries({ queryKey: chatKeyOf(occurrenceId) });
      chat.set({ asking: undefined });
    } else {
      answer(() => ({ failed: error instanceof Error ? error.message : "That did not work" }));
    }
  } finally {
    if (abort === controller) chat.set({ busy: false });
  }
}

export const stopChat = () => abort?.abort();

/** Forgets the conversation, on the server too. */
export async function startAgain(queryClient: QueryClient, occurrenceId: number) {
  stopChat();
  chat.set({ asking: undefined });
  await request(`/api/chat?occurrence=${occurrenceId}`, { method: "DELETE" });
  await queryClient.invalidateQueries({ queryKey: chatKeyOf(occurrenceId) });
}
