import { captionKey, type OccurrenceCaption } from "@app/contracts";
import { useQuery } from "@tanstack/react-query";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { useRecently } from "@app/features/shared/client/clock-store";
import { useLiveChoice } from "@app/features/graph/client/use-graph";

const PAUSE_MS = 11_000;
const ENOUGH_LINES = 2;

const asked = new Map<number, string[]>();

/**
 * One useful question when somebody thinking aloud goes quiet, such as "Who is this for?". One a pause,
 * never an interruption, and it goes away by itself when they carry on.
 */
export function useNudge(
  occurrenceId: number,
  captions: readonly OccurrenceCaption[],
  listening: boolean,
): string | undefined {
  const choice = useLiveChoice();
  const last = captions.at(-1);
  const talking = useRecently(last?.at, PAUSE_MS);
  const quiet =
    listening &&
    choice.data?.enabled === true &&
    captions.length >= ENOUGH_LINES &&
    last !== undefined &&
    !talking;
  const nudge = useQuery({
    queryKey: ["nudge", occurrenceId, last && captionKey(last.sessionId, last.id)],
    queryFn: async ({ signal }) => {
      const before = asked.get(occurrenceId) ?? [];
      const { question } = await request<{ question: string | null }>("/api/graph/nudge", {
        ...jsonRequest("POST", { occurrenceId, asked: before }),
        signal,
      });
      if (question) asked.set(occurrenceId, [...before, question]);
      return question;
    },
    enabled: quiet,
    staleTime: Infinity,
    retry: false,
  });
  return quiet ? (nudge.data ?? undefined) : undefined;
}
