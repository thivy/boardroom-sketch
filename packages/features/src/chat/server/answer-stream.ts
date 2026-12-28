import type { ChatEvent } from "@app/contracts";
import { SSE_HEADERS, sseFrame } from "@app/features/shared/server/http";
import type { Conversation } from "@app/features/chat/server/conversations";

/**
 * Sends `message` to the conversation and streams the answer as server-sent events: `delta`s, then
 * `done`, or `error`. The conversation is busy until the stream ends, and stops answering when the
 * request is abandoned. `onAnswer` gets what was answered, also when it was cut short.
 */
export function answerStream(
  conversation: Conversation,
  message: string,
  requestSignal: AbortSignal,
  onAnswer: (text: string) => void,
): Response {
  conversation.busy = true;
  conversation.lastUsed = Date.now();

  const stop = new AbortController();
  requestSignal.addEventListener("abort", () => stop.abort(), { once: true });
  let answer = "";
  const finish = () => {
    if (!conversation.busy) return;
    if (answer) onAnswer(answer);
    conversation.busy = false;
    conversation.lastUsed = Date.now();
  };
  let iterator: AsyncIterator<ChatEvent>;

  const stream = new ReadableStream<Uint8Array>({
    start() {
      iterator = conversation.session.send(message, stop.signal)[Symbol.asyncIterator]();
    },
    async pull(controller) {
      try {
        const { done, value } = await iterator.next();
        if (done) {
          finish();
          controller.enqueue(sseFrame("done", {}));
          controller.close();
          return;
        }
        if (value.type === "delta") answer += value.text;
        controller.enqueue(sseFrame(value.type, value));
      } catch (error) {
        finish();
        const message = error instanceof Error ? error.message : "The assistant failed";
        controller.enqueue(sseFrame("error", { message }));
        controller.close();
      }
    },
    async cancel() {
      stop.abort();
      await iterator.return?.();
      finish();
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
