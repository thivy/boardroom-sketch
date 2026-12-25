import { createChatHandlers } from "@app/features/chat/server";
import { createCopilotSession, forgetCopilotSession } from "@app/agents/copilot";
import { activeAccount } from "./settings-handlers";
import { chatStore, transcriptStore } from "./storage";

// Where answers come from. Swap the two Copilot functions to use another assistant.
export const chatHandlers = createChatHandlers({
  account: activeAccount,
  createChatSession: createCopilotSession,
  forgetChatSession: forgetCopilotSession,
  chats: chatStore,
  transcripts: transcriptStore,
});
