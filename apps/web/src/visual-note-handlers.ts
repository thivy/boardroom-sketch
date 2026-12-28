import {
  createNoteHandlers,
  createPhotoAnalysis,
  createSceneHandler,
} from "@app/features/visual-notes/server";
import { activeAccount, agentsFor } from "@app/web/settings-handlers";
import { visualNoteStore } from "@app/web/storage";
import { prototypeFromNote } from "@app/web/poc-handlers";

const analysis = createPhotoAnalysis(visualNoteStore, activeAccount, agentsFor, prototypeFromNote);
export const noteHandlers = createNoteHandlers(visualNoteStore, analysis);
export const sceneHandler = createSceneHandler(visualNoteStore);
