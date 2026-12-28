import type {
  CaptionSource,
  Housekeeping,
  RecordingObserver,
  SettingsStore,
  TranscriptStore,
} from "@app/contracts";
import {
  discover,
  listWindows,
  prepareSource,
} from "@app/features/captions/server/meeting-handlers";
import {
  UNDO_MS,
  arrangeOccurrence,
  createEmpty,
  deleteOccurrence,
  getOccurrence,
  importTranscript,
  listOccurrences,
  updateOccurrence,
} from "@app/features/captions/server/occurrence-handlers";
import { createRecorder } from "@app/features/captions/server/recorder";
import {
  listRecordings,
  pauseRecording,
  startRecording,
  stopRecording,
  streamRecording,
} from "@app/features/captions/server/recording-handlers";
import { sayThought } from "@app/features/captions/server/thought-handlers";
import { createThoughtSource, isThought } from "@app/features/captions/server/thought-source";

const PURGE_EVERY_MS = 10 * 60 * 1000;

export type CaptionHandlerDeps = {
  source: CaptionSource;
  store: TranscriptStore;
  house: Housekeeping;
  settings: SettingsStore;
  /** They follow each recording as it happens. */
  observers?: RecordingObserver[];
};

/** Composes the caption endpoint groups into plain `(Request) => Response` handlers. */
export function createCaptionHandlers({
  source,
  store,
  house,
  settings,
  observers = [],
}: CaptionHandlerDeps) {
  const thoughts = createThoughtSource();
  const recorder = createRecorder(
    (meetingId) => (isThought(meetingId) ? thoughts.source : source),
    store,
    observers,
  );

  const purge = () => void house.purgeDeleted(Date.now() - UNDO_MS).catch(() => {});
  purge();
  setInterval(purge, PURGE_EVERY_MS).unref?.();

  return {
    /** Not an endpoint: ends every recording, with everything in it saved. */
    stopAll: () => recorder.stopAll(),
    discover: () => discover(source, store, recorder),
    windows: () => listWindows(source),
    prepare: (request: Request) => prepareSource(request, source),
    recordings: () => listRecordings(recorder),
    startRecording: (request: Request) => startRecording(request, recorder),
    pauseRecording: (request: Request) => pauseRecording(request, recorder),
    stopRecording: (request: Request) => stopRecording(request, recorder),
    stream: (request: Request) => streamRecording(request, recorder),
    say: (request: Request) => sayThought(request, thoughts, recorder, settings),
    occurrences: (request: Request) => listOccurrences(request, store),
    occurrence: (request: Request) => getOccurrence(request, store),
    createEmpty: (request: Request) => createEmpty(request, store),
    importTranscript: (request: Request) => importTranscript(request, store),
    updateOccurrence: (request: Request) => updateOccurrence(request, store),
    deleteOccurrence: (request: Request) => deleteOccurrence(request, house, recorder),
    arrangeOccurrence: (request: Request) => arrangeOccurrence(request, house, recorder),
  };
}
