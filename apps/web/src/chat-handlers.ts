import { createChatHandlers } from "@app/features/chat/server";
import { agentsFor, forgetAsk } from "@app/agents/copilot";
import { activeAccount } from "./settings-handlers";
import { chatStore, transcriptStore } from "./storage";

export const chatHandlers = createChatHandlers({
  account: activeAccount,
  agentsFor,
  forgetAsk,
  chats: chatStore,
  transcripts: transcriptStore,
});
