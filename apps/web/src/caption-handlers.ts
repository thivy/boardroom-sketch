import { createCaptionHandlers } from "@app/features/captions/server";
import { teamsCdp } from "@app/teams-cdp";
import { chatHandlers } from "./chat-handlers";
import { recordingObservers } from "./graph-handlers";
import { housekeeping, settingsStore, transcriptStore } from "./storage";

// While developing, an edit loads this file again. The recordings of the copy before it have to end, or
// every line would be saved twice.
const reloaded = globalThis as { boardroomStopRecordings?: () => Promise<void> };
void reloaded.boardroomStopRecordings?.();

// The one place the captions feature meets its adapters: where captions come from, and where
// transcripts are kept. Swap `teamsCdp()` to read captions from somewhere else.
export const captionHandlers = createCaptionHandlers({
  source: teamsCdp(),
  store: transcriptStore,
  house: housekeeping,
  settings: settingsStore,
  observers: recordingObservers,
  forgetChats: chatHandlers.forget,
});
reloaded.boardroomStopRecordings = captionHandlers.stopAll;
