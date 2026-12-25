import { copilotModels } from "@app/agents/copilot";
import { createVisualReadHandler } from "@app/features/visual-notes/server";
import { activeAccount } from "./settings-handlers";
import { visualNoteStore } from "./storage";

export const visualReadHandler = createVisualReadHandler(
  visualNoteStore,
  activeAccount,
  copilotModels.structured,
);
