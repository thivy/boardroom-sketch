import { createChatHandlers } from "@app/features/chat/server";
import { forgetAsk } from "@app/agents/copilot";
import { activeAccount, agentsFor, askModel } from "./settings-handlers";
import { chatStore, transcriptStore } from "./storage";

export const chatHandlers = createChatHandlers({
  account: activeAccount,
  agentsFor,
  askModel,
  forgetAsk,
  chats: chatStore,
  transcripts: transcriptStore,
});
