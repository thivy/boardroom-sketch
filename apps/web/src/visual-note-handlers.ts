import { createNoteHandlers, createPhotoAnalysis } from "@app/features/visual-notes/server";
import { activeAccount, agentsFor } from "./settings-handlers";
import { visualNoteStore } from "./storage";

const analysis = createPhotoAnalysis(visualNoteStore, activeAccount, agentsFor);
export const noteHandlers = createNoteHandlers(visualNoteStore, analysis);
