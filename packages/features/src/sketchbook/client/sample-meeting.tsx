import { Button } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { cn, vars } from "@app/ui/lib/utils";
import { MeetingIcon, RotateCcwIcon } from "@app/ui/components/icons";
import { useMemo, type ReactElement } from "react";
import { AppHeader } from "@app/features/app-header";
import { createStore } from "@app/features/shared/client/create-store";
import { FlowDrawing, strokesOnPath } from "@app/features/shared/client/flow/flow-drawing";
import { elapsed } from "@app/features/shared/client/format";
import { LinkButton } from "@app/features/shared/client/link-button";
import {
  clearFocus,
  focusNode,
  focusPath,
  useMeetingFocus,
} from "@app/features/shared/client/meeting-focus";
import { startPlay, stopPlayback, usePlayback } from "@app/features/shared/client/playback-store";
import { pencilVar } from "@app/features/shared/client/theme";
import { buildFlow, type LooseLine } from "@app/features/shared/flow/flow-model";
import {
  SAMPLE_LINES,
  SAMPLE_MOMENTS,
  SAMPLE_NODES,
  SAMPLE_QUOTES,
  SAMPLE_SPEAKERS,
} from "@app/features/sketchbook/client/sample";

const STARTS = SAMPLE_LINES.map((line) => line.at);
/** Lines that are still loose while it plays, so the pencil is seen before it settles. */
const LAG = 1;

const sample = createStore({ seen: false });

const again = () => {
  stopPlayback();
  clearFocus();
  startPlay(STARTS);
};

/** Starts by itself when the page opens, and stops when it is left. */
function autoplay(element: HTMLElement | null) {
  if (!element) return;
  if (!sample.get().seen) again();
  sample.set({ seen: true });
  return () => stopPlayback();
}

const SAYS: { until: number; text: string }[] = [
  { until: 1, text: "Follow each speaker’s color through the conversation." },
  { until: 3, text: "Raj disagrees. Red marks a point of contention." },
  { until: 5, text: "They agree on a launch date. The decision is now confirmed." },
  { until: 7, text: "Raj takes ownership of the release notes." },
  {
    until: 11,
    text: "An idea you could show on a screen. The app would build it while they talk.",
  },
  { until: 14, text: "An unanswered question stays open." },
  { until: 99, text: "Nobody has asked the courier, and the app says so before they leave." },
];

/** A short, clearly labelled example that needs no meeting, account or set-up. */
export function SampleMeeting({
  recordLink,
}: {
  recordLink: ReactElement<Record<string, unknown>>;
}) {
  const at = usePlayback((state) => state.at);
  const mode = usePlayback((state) => state.mode);
  const progress = usePlayback((state) => state.progress);
  const nodeId = useMeetingFocus((state) => state.nodeId);
  const path = useMeetingFocus((state) => state.path);
  const lit = useMeetingFocus((state) => state.lines);
  const playing = mode === "play" && progress < 1;

  const { flow, loose, shown } = useMemo(() => {
    const shown = playing ? SAMPLE_LINES.filter((line) => line.at <= at) : SAMPLE_LINES;
    const until = playing ? (shown.at(-1 - LAG)?.at ?? 0) : undefined;
    const loose = playing
      ? shown.slice(-LAG).map((line, index, last): LooseLine => ({
          line: line.key,
          speaker: line.speaker.key,
          colour: line.colour,
          words: line.text.split(" ").length,
          saying: index === last.length - 1,
          passedOver: false,
        }))
      : [];
    return {
      shown,
      loose,
      flow: buildFlow({
        nodes: SAMPLE_NODES,
        quotes: SAMPLE_QUOTES,
        speakers: SAMPLE_SPEAKERS,
        moments: SAMPLE_MOMENTS,
        until,
        talking: loose.map((line) => line.speaker),
      }),
    };
  }, [at, playing]);

  const linesOf = (id: string) =>
    new Set(
      SAMPLE_QUOTES.filter((quote) => quote.nodeId === id).map((quote) => `0:${quote.captionId}`),
    );
  const says = SAYS.find((note) => shown.length <= note.until)!.text;
  const cue = useEntrance("detail");

  return (
    <div ref={autoplay} className="flex h-full min-h-0 flex-col">
      <AppHeader
        title={
          <h1 className="flex min-w-0 items-center gap-3">
            <span className="truncate font-serif text-base font-semibold">Spring launch</span>
            <span className="rounded-full bg-highlight/15 px-2.5 py-1 text-xs font-medium text-highlight">
              Sample
            </span>
          </h1>
        }
      >
        <Button size="sm" variant="ghost" onClick={again}>
          <RotateCcwIcon /> Replay
        </Button>
        <LinkButton link={recordLink} size="sm" variant="default">
          <MeetingIcon /> Record a meeting
        </LinkButton>
      </AppHeader>
      <div className="flex min-h-0 flex-1">
        <ScrollArea
          className="m-2 w-[clamp(16rem,21vw,22rem)] shrink-0 rounded-panel bg-shelf max-md:hidden"
          aria-label="Sample transcript"
        >
          <ol className="p-5">
            {shown.map((line, index) => (
              <li
                key={line.key}
                className={cn(
                  "grid animate-rise grid-cols-[7px_1fr] gap-x-2.5 pb-4 transition-opacity duration-500",
                  lit.size > 0 && !lit.has(line.key) && "opacity-35",
                )}
                // The newest line is kept in sight as they arrive.
                ref={(item) =>
                  playing && index === shown.length - 1
                    ? item?.scrollIntoView({ block: "nearest" })
                    : undefined
                }
              >
                <span
                  className="mt-1.5 size-[7px] rounded-full bg-(--speaker)"
                  style={vars({ "--speaker": pencilVar(line.colour) })}
                />
                <span>
                  <span className="flex justify-between text-[12.5px]">
                    <b className="font-semibold">{line.speaker.name}</b>
                    <span className="text-muted-foreground tabular-nums">
                      {elapsed(line.at - STARTS[0])}
                    </span>
                  </span>
                  <span
                    className={cn(
                      playing && index === shown.length - 1 ? "text-base font-medium" : "text-sm",
                      "block leading-snug",
                    )}
                  >
                    {line.text}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </ScrollArea>
        <div className="flex min-w-0 flex-1 flex-col">
          <p
            key={says}
            ref={cue}
            aria-live="polite"
            className="mx-5 mt-5 rounded-xl bg-shelf px-4 py-3 text-sm font-medium"
          >
            {playing ? says : "Select anything to see the words behind it."}
          </p>
          <div className="mt-3 min-h-0 flex-1">
            <FlowDrawing
              flow={flow}
              loose={loose}
              selectedId={nodeId}
              path={path}
              onClear={clearFocus}
              onSelectItem={(item) =>
                item.id === nodeId ? clearFocus() : focusNode(item.id, linesOf(item.id))
              }
              onSelectPath={(next) =>
                focusPath(
                  next,
                  new Set(
                    next ? strokesOnPath(flow.strokes, next).map((stroke) => stroke.line) : [],
                  ),
                )
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
