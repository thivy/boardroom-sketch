import { createCaptionHandlers } from "@app/features/captions/server";
import { teamsWorkIq } from "@app/teams-workiq";
import { recordingObservers } from "@app/web/graph-handlers";
import { housekeeping, settingsStore, transcriptStore } from "@app/web/storage";

// While developing, an edit loads this file again. The recordings of the copy before it have to end, or
// every line would be saved twice.
const reloaded = globalThis as { boardroomStopRecordings?: () => Promise<void> };
void reloaded.boardroomStopRecordings?.();

export const captionHandlers = createCaptionHandlers({
  source: teamsWorkIq(),
  store: transcriptStore,
  house: housekeeping,
  settings: settingsStore,
  observers: recordingObservers,
});
reloaded.boardroomStopRecordings = captionHandlers.stopAll;
