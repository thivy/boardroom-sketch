import { createChatHandlers } from "@app/features/chat/server";
import { forgetAsk } from "@app/agents/copilot";
import { activeAccount, agentsFor, askModel, askEffort } from "@app/web/settings-handlers";
import { chatStore, transcriptStore } from "@app/web/storage";

export const chatHandlers = createChatHandlers({
  account: activeAccount,
  agentsFor,
  askModel,
  askEffort,
  forgetAsk,
  chats: chatStore,
  transcripts: transcriptStore,
});
