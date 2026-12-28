import type { ChatEvent, ChatSession } from "@app/contracts";
import type { CopilotSession } from "@microsoft/copilot-sdk";
import { createHash } from "node:crypto";
import { copilotClient } from "@app/agents/copilot/runtime";

export const sessionIdOf = (key: string) =>
  `boardroom-${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;

/** Deletes the conversation `key` names from the computer. What Copilot was already sent cannot be taken back. */
export async function forgetCopilotSession(key: string): Promise<void> {
  const copilot = await copilotClient();
  const sessionId = sessionIdOf(key);
  if (await copilot.getSessionMetadata(sessionId)) await copilot.deleteSession(sessionId);
}

export function wrap(session: CopilotSession): ChatSession {
  return {
    send(prompt, signal) {
      return (async function* () {
        signal.throwIfAborted();
        const queue: (ChatEvent | "end")[] = [];
        let wake: (() => void) | undefined;
        const push = (event: ChatEvent | "end") => {
          queue.push(event);
          wake?.();
        };

        // Models that do not stream send the whole answer at once; streamed ones also send it at the end.
        const streamed = new Set<string>();
        const unsubscribe = [
          session.on("assistant.message_delta", (event) => {
            streamed.add(event.data.messageId);
            push({ type: "delta", text: event.data.deltaContent });
          }),
          session.on("assistant.message", (event) => {
            if (!streamed.has(event.data.messageId) && event.data.content) {
              push({ type: "delta", text: event.data.content });
            }
          }),
          session.on("session.error", (event) =>
            push({ type: "error", message: event.data.message }),
          ),
          session.on("session.idle", () => push("end")),
        ];
        const abort = () => {
          push("end");
          void session.abort().catch(() => {});
        };
        signal.addEventListener("abort", abort, { once: true });

        try {
          await session.send(prompt);
          while (true) {
            const next = queue.shift();
            if (next === "end") return;
            if (next) yield next;
            else if (signal.aborted) return;
            else await new Promise<void>((resolve) => (wake = resolve));
          }
        } finally {
          signal.removeEventListener("abort", abort);
          for (const stop of unsubscribe) stop();
        }
      })();
    },

    close: () => session.disconnect(),
  };
}
