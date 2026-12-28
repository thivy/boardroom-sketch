import type {
  ActiveRecording,
  Gap,
  Occurrence,
  OccurrenceCaption,
  OccurrenceTranscript,
  SessionEnd,
} from "@app/contracts";
import { speakerKey } from "@app/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { request } from "@app/features/shared/client/api-request";
import {
  followRecording,
  useLiveStore,
  type Connection,
} from "@app/features/captions/client/live-store";

const EMPTY_CAPTIONS: OccurrenceCaption[] = [];
const EMPTY_GAPS: Gap[] = [];

export const RECORDINGS_KEY = ["captions", "recordings"];
export const occurrenceKey = (id: number) => ["meetings", "item", id];

/** The recordings running on the server, wherever they were started from. */
export function useRecordings() {
  return useQuery({
    queryKey: RECORDINGS_KEY,
    queryFn: () => request<ActiveRecording[]>("/api/captions/recordings"),
    refetchInterval: 3_000,
    staleTime: 0,
  });
}

export type Transcript = {
  occurrence: Occurrence | undefined;
  captions: OccurrenceCaption[];
  /** Everybody who has spoken, in the order they first did, including somebody who only just started. */
  speakers: { key: string; name: string }[];
  gaps: Gap[];
  /** Set while it is being recorded. */
  recording: ActiveRecording | undefined;
  connection: Connection;
  /** How the recording ended, when it did while somebody was watching. */
  ended: { reason: SessionEnd; at: number } | undefined;
  loading: boolean;
  error: Error | null;
};

/** One occurrence's lines: from the stream while it is being recorded, from the database otherwise. */
export function useTranscript(id: number): Transcript {
  const queryClient = useQueryClient();
  const recordings = useRecordings();
  const running = recordings.data?.find((item) => item.session.occurrenceId === id);

  const saved = useQuery({
    queryKey: occurrenceKey(id),
    queryFn: async () => {
      const found = await request<OccurrenceTranscript>(`/api/meetings/item?id=${id}`);
      const active = queryClient
        .getQueryData<ActiveRecording[]>(RECORDINGS_KEY)
        ?.find((item) => item.session.occurrenceId === id);
      if (active) followRecording(active);
      return found;
    },
    // A recording can start again in the same sitting, or end while the page is open.
    refetchInterval: (query) =>
      query.state.data?.occurrence.endedAt === null || running ? 5_000 : false,
    staleTime: 0,
  });

  const following = useLiveStore((state) => state.recording?.session.occurrenceId === id);
  const live = useLiveStore((state) => (following ? state.captions : EMPTY_CAPTIONS));
  const liveGaps = useLiveStore((state) => (following ? state.gaps : EMPTY_GAPS));
  const recording = useLiveStore((state) => (following ? state.recording : undefined));
  const connection = useLiveStore((state) => (following ? state.connection : "idle"));
  const ended = useLiveStore((state) => (following ? state.ended : undefined));
  const onAir = following && connection !== "closed";
  const captions = following && live.length > 0 ? live : (saved.data?.captions ?? EMPTY_CAPTIONS);
  const known = saved.data?.occurrence.speakers;
  const speakers = useMemo(() => {
    const all = new Map((known ?? []).map(({ key, name }) => [key, name]));
    // Only the newest lines can be from somebody the saved copy does not know yet.
    for (const caption of captions.slice(-40)) {
      const key = speakerKey(caption);
      if (!all.has(key)) all.set(key, caption.speaker);
    }
    return [...all].map(([key, name]) => ({ key, name }));
  }, [known, captions]);

  return {
    occurrence: saved.data?.occurrence,
    captions,
    speakers,
    gaps: following && live.length > 0 ? liveGaps : (saved.data?.gaps ?? EMPTY_GAPS),
    recording: onAir ? recording : undefined,
    connection: following ? connection : "idle",
    ended,
    loading: saved.isPending,
    error: saved.error,
  };
}
