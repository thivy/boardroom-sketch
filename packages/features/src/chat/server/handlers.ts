import {
  createConversations,
  type ConversationDeps,
} from "@app/features/chat/server/conversations";
import {
  clearMessages,
  listMessages,
  sendMessage,
} from "@app/features/chat/server/message-handlers";

/** Composes the chat endpoint groups into plain `(Request) => Response` handlers. */
export function createChatHandlers(deps: ConversationDeps) {
  const conversations = createConversations(deps);

  return {
    messages: (request: Request) => listMessages(request, deps),
    send: (request: Request) => sendMessage(request, conversations, deps),
    clear: (request: Request) => clearMessages(request, conversations, deps),
  };
}
