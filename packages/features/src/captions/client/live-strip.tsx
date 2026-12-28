import { speakerKey } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { cn } from "@app/ui/lib/utils";
import { XIcon } from "@app/ui/components/icons";
import type { ReactNode } from "react";
import { useRecently } from "@app/features/shared/client/clock-store";
import { handPath } from "@app/features/shared/client/sketch/scribble";
import { pencilVar } from "@app/features/shared/client/theme";
import { coloursOf } from "@app/features/shared/flow/palette";
import { Elapsed, RecordingMark } from "@app/features/captions/client/recording-bar";
import { useRecordings, useTranscript } from "@app/features/captions/client/use-transcript";

const SAYING_MS = 2_600;

/** The pencil that moves while somebody speaks and rests while nobody does. */
function LivePencil({ seed, moving, colour }: { seed: string; moving: boolean; colour: number }) {
  return (
    <svg viewBox="0 0 90 26" aria-hidden="true" className="h-6 w-21 shrink-0">
      <path
        key={seed}
        d={handPath([2, 13], [88, 13], seed, moving ? 9 : 1.4)}
        pathLength={1}
        strokeDasharray="1"
        fill="none"
        stroke={pencilVar(colour)}
        strokeWidth="2.2"
        strokeLinecap="round"
        className={cn(
          moving ? "animate-[draw_900ms_ease-out_both]" : "animate-breathe origin-center",
        )}
      />
    </svg>
  );
}

/**
 * A slim strip that stays above Teams: whether it is recording, what is being said, and what has just
 * been decided. It follows the recording that spoke last.
 */
export function LiveStrip({
  news,
  open,
  hide,
}: {
  /** What was just decided, from the graph. */
  news: (occurrenceId: number) => ReactNode;
  /** Brings the app itself to the front. */
  open: () => void;
  /** Puts the strip away until the next recording. */
  hide?: () => void;
}) {
  const recordings = useRecordings();
  const [recording] = [...(recordings.data ?? [])].sort(
    (a, b) => (b.lastCaptionAt ?? 0) - (a.lastCaptionAt ?? 0),
  );
  return (
    <div className="flex h-dvh items-center gap-3 bg-sidebar px-4 [-webkit-app-region:drag]">
      {recording ? (
        <Strip
          key={recording.session.occurrenceId}
          occurrenceId={recording.session.occurrenceId}
          news={news}
        />
      ) : (
        <p className="flex-1 text-[13px] text-muted-foreground">Nothing is being recorded</p>
      )}
      <Button size="sm" onClick={open} className="[-webkit-app-region:no-drag]">
        Open
      </Button>
      {hide && (
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={hide}
          aria-label="Hide this strip"
          title="Hide until the next recording"
          className="-ml-1.5 text-muted-foreground [-webkit-app-region:no-drag]"
        >
          <XIcon className="size-4" />
        </Button>
      )}
    </div>
  );
}

function Strip({ occurrenceId, news }: { occurrenceId: number; news: (id: number) => ReactNode }) {
  const { captions, recording, speakers } = useTranscript(occurrenceId);
  const status = useEntrance("fade", recording?.state);
  const last = captions.at(-1);
  const moving = useRecently(last?.at, SAYING_MS);
  const colour = last && coloursOf(speakers).get(speakerKey(last));
  return (
    <>
      {recording && (
        <span ref={status} className="flex shrink-0 items-center gap-2 text-[12.5px] font-medium">
          <RecordingMark state={recording.state} />
          <Elapsed since={recording.session.startedAt} />
        </span>
      )}
      <LivePencil seed={last?.id ?? "resting"} moving={moving} colour={colour ?? -1} />
      <span className="relative min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-tight">
          {last ? last.text : recording?.kind === "thought" ? "Thinking aloud" : "Listening"}
        </span>
        {news(occurrenceId)}
      </span>
    </>
  );
}
