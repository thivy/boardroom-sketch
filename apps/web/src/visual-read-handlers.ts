import { createVisualReadHandler } from "@app/features/visual-notes/server";
import { activeAccount, agentsFor } from "@app/web/settings-handlers";
import { visualNoteStore } from "@app/web/storage";

export const visualReadHandler = createVisualReadHandler(visualNoteStore, activeAccount, agentsFor);
