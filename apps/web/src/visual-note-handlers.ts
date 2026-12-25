import { copilotModels } from "@app/agents/copilot";
import { createNoteHandlers, createPhotoAnalysis } from "@app/features/visual-notes/server";
import { activeAccount } from "./settings-handlers";
import { visualNoteStore } from "./storage";

const analysis = createPhotoAnalysis(visualNoteStore, activeAccount, copilotModels.structured);
export const noteHandlers = createNoteHandlers(visualNoteStore, analysis);
