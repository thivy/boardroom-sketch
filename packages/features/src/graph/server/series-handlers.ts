import type {
  Echo,
  LeftOpen,
  Occurrence,
  SeriesStore,
  Theme,
  TranscriptStore,
} from "@app/contracts";
import { idParam, json, readJson, rejectNonJson } from "@app/features/shared/server/http";

/** What an occurrence has to do with the others in its series. */
export type SeriesView = {
  meetingId: string;
  /** Newest first, this one included. */
  occurrences: Pick<Occurrence, "id" | "title" | "startedAt" | "endedAt">[];
  echoes: Echo[];
  themes: Theme[];
  leftOpen: LeftOpen | null;
};

/** `GET ?occurrence=<id>` */
export async function getSeries(
  request: Request,
  series: SeriesStore,
  transcripts: TranscriptStore,
): Promise<Response> {
  const occurrenceId = idParam(request, "occurrence");
  if (occurrenceId === undefined) return json({ error: "Missing occurrence" }, 400);
  const found = await transcripts.getOccurrence(occurrenceId);
  if (!found) return json({ error: "No such meeting" }, 404);
  const { meetingId } = found.occurrence;
  return json({
    meetingId,
    occurrences: (await transcripts.listOccurrences({ meetingId })).map(
      ({ id, title, startedAt, endedAt }) => ({ id, title, startedAt, endedAt }),
    ),
    echoes: await series.echoes(occurrenceId),
    themes: await series.themes(meetingId),
    leftOpen: (await series.leftOpen(occurrenceId)) ?? null,
  } satisfies SeriesView);
}

/** `POST { meetingId, a, b }`: two topics have nothing to do with each other; they are never linked again. */
export async function markUnrelated(request: Request, series: SeriesStore): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { meetingId, a, b } = await readJson<{ meetingId: string; a: string; b: string }>(request);
  if (!meetingId || !a || !b) return json({ error: "Missing meetingId, a or b" }, 400);
  await series.rejectLink(meetingId, a, b);
  return json({});
}
