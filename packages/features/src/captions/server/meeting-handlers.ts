import type { ActiveRecording, CaptionSource, Meeting, TranscriptStore } from "@app/contracts";
import { errorMessage, json, rejectNonJson } from "@app/features/shared/server/http";
import type { Recorder } from "@app/features/captions/server/recorder";

export type FoundMeeting = Meeting & {
  /** How many times it has been recorded before, and when last. */
  recorded: number;
  lastRecordedAt: number | null;
};

/** What the app can see of Teams right now. The start page asks for it every few seconds. */
export type Discovery = {
  connected: boolean;
  /** Whether the app can restart Teams itself on this computer. */
  canPrepare: boolean;
  /** The most likely meeting first: one not being recorded yet, then the most recently recorded. */
  meetings: FoundMeeting[];
  recordings: ActiveRecording[];
  /** Why Teams could not be reached. */
  problem?: string;
};

/** `GET`: whether Teams can be read, and the meetings in it. It answers 200 either way. */
export async function discover(
  source: CaptionSource,
  store: TranscriptStore,
  recorder: Recorder,
): Promise<Response> {
  const base = { canPrepare: source.canPrepare ?? false, recordings: recorder.active() };
  try {
    const found = await source.listMeetings();
    const meetings = await Promise.all(
      found.map(async (meeting): Promise<FoundMeeting> => {
        const earlier = await store.listOccurrences({ meetingId: meeting.id });
        return {
          ...meeting,
          recorded: earlier.length,
          lastRecordedAt: earlier[0]?.startedAt ?? null,
        };
      }),
    );
    const running = new Set(base.recordings.map((recording) => recording.meetingId));
    meetings.sort(
      (a, b) =>
        Number(running.has(a.id)) - Number(running.has(b.id)) ||
        (b.lastRecordedAt ?? 0) - (a.lastRecordedAt ?? 0),
    );
    return json({ ...base, connected: true, meetings } satisfies Discovery);
  } catch (error) {
    const problem = errorMessage(error, "Teams could not be reached");
    return json({ ...base, connected: false, meetings: [], problem } satisfies Discovery);
  }
}

/** `GET`: the windows the source can see, to explain why no meeting was found. */
export async function listWindows(source: CaptionSource): Promise<Response> {
  try {
    return json((await source.listWindows?.()) ?? []);
  } catch (error) {
    return json({ error: errorMessage(error, "Could not list windows") }, 502);
  }
}

/** `POST`: lets the source get Teams ready to be read, if it has a way to. */
export async function prepareSource(request: Request, source: CaptionSource): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  if (!source.prepare) return json({ error: "This source cannot restart Teams" }, 501);
  try {
    await source.prepare();
    return json({});
  } catch (error) {
    return json({ error: errorMessage(error, "Could not prepare Teams") }, 500);
  }
}
