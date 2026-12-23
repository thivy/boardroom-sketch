import type { ActiveRecording, Occurrence, OccurrenceCaption, SessionEnd } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import {
  EyeOffIcon,
  LoaderCircleIcon,
  MessageSquareTextIcon,
  PencilIcon,
  ScrollTextIcon,
  ShapesIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { AppHeader } from "../../app-header";
import { useRecently } from "../../shared/client/clock-store";
import { createStore } from "../../shared/client/create-store";
import { clockTime, duration, friendlyDay, plural, recordedMs } from "../../shared/client/format";
import { clearFocus, useMeetingFocus } from "../../shared/client/meeting-focus";
import {
  openPanel,
  togglePanel,
  useMeetingPanel,
  type MeetingPanel,
} from "../../shared/client/meeting-panel";
import { usePlayback } from "../../shared/client/playback-store";
import { setSafeView, useSafeView } from "../../shared/client/safe-view";
import { EndNotice } from "./end-notice";
import { MeetingMenu } from "./meeting-menu";
import { MeetingTitle } from "./meeting-title";
import { DriftBanner, DriftButton, listenForDrift, ReplayBar } from "./replay";

const layout = createStore({ transcript: true });

/** How long after somebody sounds like leaving the list of loose ends still matters. */
const WRAP_UP_MS = 6 * 60_000;

export type MeetingScreenProps = {
  occurrence: Occurrence | undefined;
  captions: readonly OccurrenceCaption[];
  recording: ActiveRecording | undefined;
  ended: { reason: SessionEnd; at: number } | undefined;
  loading: boolean;
  error: Error | null;
  /** How many things are unfinished, for the button that shows them. */
  inPencil: number;
  /** The other occurrences of its series, newest first. */
  series: readonly { id: number; title: string; startedAt: number }[];

  recordingBar: ReactNode;
  transcript: ReactNode;
  drawing: ReactNode;
  /** Shown in place of the drawing until somebody speaks. */
  waiting: ReactNode;
  /** What it came to, under a finished drawing. */
  outcomes: ReactNode;
  /** The selected item, when there is one. */
  item: ReactNode;
  panels: Record<
    MeetingPanel,
    (options: { wrappingUp: boolean; onClose: () => void }) => ReactNode
  >;
  /** Where somebody thinking aloud writes. */
  composer?: ReactNode;
  versions?: ReactNode;
  organise?: ReactNode;
  /** Other meetings that are being recorded at the same time. */
  alsoLive?: ReactNode;

  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  /** Go to another occurrence, after this one was split, joined or deleted. */
  onMoved: (occurrenceId: number | undefined) => void;
  /** Teams is not connected, so recording has to start from its own page. */
  onReconnect: () => void;
};

const PANELS: { id: MeetingPanel; label: string; icon: ReactNode; hidden?: boolean }[] = [
  { id: "pencil", label: "Still in pencil", icon: <PencilIcon /> },
  { id: "ideas", label: "Prototypes", icon: <ShapesIcon /> },
  { id: "ask", label: "Ask", icon: <MessageSquareTextIcon />, hidden: true },
];

/** A meeting's facts in a line: when, how long, how many voices. */
function Facts({ occurrence, live }: { occurrence: Occurrence; live: boolean }) {
  const voices = occurrence.speakers.length;
  return (
    <span className="shrink-0 truncate text-[13px] text-muted-foreground max-lg:hidden">
      {friendlyDay(occurrence.startedAt)}, {clockTime(occurrence.startedAt)}
      {!live && ` · ${duration(recordedMs(occurrence.sessions))}`}
      {voices > 1 && ` · ${plural(voices, "voice")}`}
      {occurrence.confidential && " · confidential"}
    </span>
  );
}

/** One meeting: its transcript, its drawing, and everything that came of it, on one page. */
export function MeetingScreen(props: MeetingScreenProps) {
  const { occurrence, captions, recording, ended } = props;
  const showTranscript = layout.useStore((state) => state.transcript);
  const open = useMeetingPanel((state) => state.open);
  const answeredAt = useMeetingPanel((state) => state.answeredAt);
  const wrappingUpAt = useMeetingFocus((state) => state.wrappingUpAt);
  const safe = useSafeView();
  const mode = usePlayback((state) => state.mode);
  const leaving = useRecently(wrappingUpAt, WRAP_UP_MS);
  const live = recording !== undefined;

  if (props.error && !occurrence) {
    return (
      <div className="flex h-full flex-col">
        <AppHeader title="Meeting" />
        <div
          role="alert"
          className="grid flex-1 place-content-center justify-items-center gap-2 p-8 text-center"
        >
          <p className="font-pencil text-4xl">This page is not here</p>
          <p className="text-sm text-muted-foreground">{props.error.message}</p>
        </div>
      </div>
    );
  }
  if (!occurrence) {
    return (
      <div className="flex h-full flex-col">
        <AppHeader />
        {props.loading && (
          <p role="status" className="grid flex-1 place-content-center">
            <LoaderCircleIcon className="size-6 animate-spin text-graphite" />
            <span className="sr-only">Opening the meeting</span>
          </p>
        )}
      </div>
    );
  }

  const wrappingUp =
    live &&
    leaving &&
    wrappingUpAt !== undefined &&
    wrappingUpAt > answeredAt &&
    props.inPencil > 0;
  const panel: MeetingPanel | undefined = open ?? (wrappingUp ? "pencil" : undefined);
  const side =
    props.item ??
    (panel && !(safe && panel === "ask")
      ? props.panels[panel]({ wrappingUp, onClose: () => openPanel(undefined) })
      : null);
  const silent = captions.length === 0;

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      ref={(element) =>
        element
          ? listenForDrift({
              starts: () => captions.map((caption) => caption.startedAt),
              live,
              onEscape: () => (props.item ? clearFocus() : openPanel(undefined)),
            })
          : undefined
      }
    >
      <AppHeader title={<MeetingTitle occurrence={occurrence} />}>
        {props.alsoLive && <span data-private="">{props.alsoLive}</span>}
        {live ? (
          props.recordingBar
        ) : (
          <>
            <Facts occurrence={occurrence} live={live} />
            {props.versions && <span data-private="">{props.versions}</span>}
          </>
        )}
        <MeetingMenu
          occurrence={occurrence}
          series={props.series}
          live={live}
          organise={props.organise}
          openMeeting={props.openMeeting}
          onMoved={props.onMoved}
        />
      </AppHeader>

      <div className="flex min-h-0 flex-1 border-t">
        {showTranscript && !safe && (
          <aside
            aria-label="What was said"
            data-private=""
            className="flex w-[clamp(17rem,23vw,24rem)] shrink-0 flex-col border-r max-md:hidden"
          >
            <div className="min-h-0 flex-1">{props.transcript}</div>
          </aside>
        )}

        <section aria-label="The drawing" className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-1 px-4 pt-2">
            {!safe && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-pressed={showTranscript}
                title={showTranscript ? "Hide what was said" : "Show what was said"}
                aria-label={showTranscript ? "Hide what was said" : "Show what was said"}
                className="max-md:hidden"
                onClick={() => layout.set({ transcript: !showTranscript })}
              >
                <ScrollTextIcon />
              </Button>
            )}
            <span className="ml-auto flex items-center gap-1">
              {live && !silent && occurrence.kind === "meeting" && (
                <DriftButton starts={() => captions.map((caption) => caption.startedAt)} />
              )}
              {PANELS.filter((item) => !(safe && item.hidden)).map(({ id, label, icon }) => (
                <Button
                  key={id}
                  size="sm"
                  variant={panel === id && !props.item ? "secondary" : "ghost"}
                  aria-pressed={panel === id && !props.item}
                  onClick={() => {
                    clearFocus();
                    if (wrappingUp && open === undefined && id === "pencil") openPanel(undefined);
                    else togglePanel(id);
                  }}
                >
                  {icon}
                  {label}
                  {id === "pencil" && props.inPencil > 0 && (
                    <span className="font-pencil text-lg leading-none">{props.inPencil}</span>
                  )}
                </Button>
              ))}
              <Button
                size="sm"
                variant={safe ? "default" : "ghost"}
                aria-pressed={safe}
                title="Hide the transcript, the chat, other meetings and what they decided, before you share your screen"
                onClick={() => setSafeView(!safe)}
              >
                <EyeOffIcon />
                {safe ? "Safe to share" : "Safe view"}
              </Button>
            </span>
          </div>

          {!live && (
            <EndNotice
              occurrence={occurrence}
              ended={ended}
              lines={captions.length}
              onMoved={props.onMoved}
              onReconnect={props.onReconnect}
            />
          )}
          {mode === "drift" && <DriftBanner />}

          {silent ? (
            live && <div className="min-h-0 flex-1">{props.waiting}</div>
          ) : live ? (
            <div className="min-h-0 flex-1">{props.drawing}</div>
          ) : (
            <div data-page="" className="min-h-0 flex-1 overflow-y-auto">
              {props.drawing}
              <ReplayBar captions={captions} />
              {mode !== "play" && props.outcomes}
            </div>
          )}
          {!safe && props.composer}
        </section>

        {side && (
          <aside
            aria-label="Details"
            data-private={panel === "ask" && !props.item ? "" : undefined}
            className={cn(
              "w-[clamp(19rem,24vw,24rem)] shrink-0 overflow-y-auto border-l bg-card/45",
              "max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:bg-popover max-lg:shadow-2xl",
            )}
          >
            {side}
          </aside>
        )}
      </div>
    </div>
  );
}
