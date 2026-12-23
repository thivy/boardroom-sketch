import { createConversations, type ConversationDeps } from "./conversations";
import { clearMessages, listMessages, sendMessage } from "./message-handlers";

/** Composes the chat endpoint groups into plain `(Request) => Response` handlers. */
export function createChatHandlers(deps: ConversationDeps) {
  const conversations = createConversations(deps);

  return {
    messages: (request: Request) => listMessages(request, deps),
    send: (request: Request) => sendMessage(request, conversations, deps),
    clear: (request: Request) => clearMessages(request, conversations, deps),
    /** Not an endpoint: removing a line forgets every conversation that may repeat it. */
    forget: (occurrenceId: number) => conversations.forget(occurrenceId),
  };
}
