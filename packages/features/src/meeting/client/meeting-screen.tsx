import type { ActiveRecording, Occurrence, OccurrenceCaption, SessionEnd } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@app/ui/components/sheet";
import { Landscape } from "@app/ui/components/landscape";
import { useIsMobile } from "@app/ui/hooks/use-mobile";
import { cn } from "@app/ui/lib/utils";
import {
  EyeOffIcon,
  ImagesIcon,
  LoaderCircleIcon,
  MessageSquareTextIcon,
  CircleDashedIcon,
  FileTextIcon,
  NetworkIcon,
  CalendarDaysIcon,
  Maximize2Icon,
  Minimize2Icon,
  UsersIcon,
  ScrollTextIcon,
  ShapesIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { AppHeader } from "../../app-header";
import { useRecently } from "../../shared/client/clock-store";
import { createStore } from "../../shared/client/create-store";
import { clockTime, duration, friendlyDay, plural, recordedMs } from "../../shared/client/format";
import {
  arrive,
  clearFocus,
  useDestination,
  useMeetingFocus,
} from "../../shared/client/meeting-focus";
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

const layout = createStore({
  transcript: true,
  mobileTranscript: false,
  view: "brief",
  focus: false,
});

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
  hasBrief: boolean;
  building: boolean;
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
  { id: "pencil", label: "Open items", icon: <CircleDashedIcon /> },
  { id: "visual", label: "Visual notes", icon: <ImagesIcon />, hidden: true },
  { id: "ideas", label: "Prototypes", icon: <ShapesIcon /> },
  { id: "ask", label: "Ask", icon: <MessageSquareTextIcon />, hidden: true },
];

function Brief({ occurrence, children }: { occurrence: Occurrence; children: ReactNode }) {
  return (
    <div className="stationery min-h-full p-3 @lg/meeting:p-6 @4xl/meeting:p-10">
      <article className="mx-auto max-w-[780px] overflow-hidden rounded-xl border bg-card shadow-float">
        <div className="relative isolate h-28 overflow-hidden">
          <Landscape />
        </div>
        <div className="relative px-5 pb-7 @lg/meeting:px-10">
          <span className="-mt-6 mb-4 grid size-12 place-items-center rounded-xl border bg-popover text-highlight shadow-control">
            <FileTextIcon className="size-6" />
          </span>
          <h2 className="text-2xl font-semibold tracking-[-0.035em] wrap-anywhere @lg/meeting:text-[30px]">
            {occurrence.title}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
            <CalendarDaysIcon className="size-4" />
            {friendlyDay(occurrence.startedAt)}, {clockTime(occurrence.startedAt)}
            <span>·</span>
            {duration(recordedMs(occurrence.sessions))}
            {occurrence.confidential && <span>· Confidential</span>}
          </div>
          {occurrence.speakers.length > 0 && (
            <p className="mt-2 flex items-start gap-2 text-[13px] text-muted-foreground">
              <UsersIcon className="mt-0.5 size-4 shrink-0" />
              <span className="wrap-anywhere">
                {occurrence.speakers.map((person) => person.name || "Unknown speaker").join(", ")}
              </span>
            </p>
          )}
          <div className="mt-6 border-t">{children}</div>
        </div>
      </article>
    </div>
  );
}

/** One meeting: its transcript, its drawing, and everything that came of it, on one page. */
export function MeetingScreen(props: MeetingScreenProps) {
  const { occurrence, captions, recording, ended } = props;
  const showTranscript = layout.useStore((state) => state.transcript);
  const view = layout.useStore((state) => state.view);
  const focus = layout.useStore((state) => state.focus);
  const mobile = useIsMobile();
  const mobileTranscript = layout.useStore((state) => state.mobileTranscript);
  const target = useDestination((state) => state.target);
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
  const privatePanel = PANELS.some((item) => item.id === panel && item.hidden);
  const side =
    props.item ??
    (panel && !(safe && privatePanel)
      ? props.panels[panel]({ wrappingUp, onClose: () => openPanel(undefined) })
      : null);
  const silent = captions.length === 0;
  const canRead = !silent && !live && props.hasBrief && !props.building && !safe && mode === "off";
  const reading = canRead && view === "brief";
  const focused = reading && focus && !side;

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      ref={(element) => {
        if (!element) return;
        if (target?.occurrenceId === occurrence.id) {
          openPanel(target.visual ? "visual" : undefined);
          if (target.line) layout.set({ transcript: true, mobileTranscript: mobile, focus: false });
          arrive(occurrence.id);
        }
        return listenForDrift({
          starts: () => captions.map((caption) => caption.startedAt),
          live,
          onEscape: () => {
            if (focused) layout.set({ focus: false });
            else if (props.item) clearFocus();
            else openPanel(undefined);
          },
        });
      }}
    >
      {!focused && (
        <AppHeader title={<MeetingTitle occurrence={occurrence} />}>
          {props.alsoLive && <span data-private="">{props.alsoLive}</span>}
          {live ? (
            props.recordingBar
          ) : (
            <>
              <span className="text-xs text-muted-foreground max-lg:hidden">
                {friendlyDay(occurrence.startedAt)} · {duration(recordedMs(occurrence.sessions))}
                {occurrence.confidential && " · Confidential"}
              </span>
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
      )}

      <div className="relative flex min-h-0 flex-1">
        {showTranscript && !safe && !mobile && !focused && (
          <aside
            aria-label="What was said"
            data-private=""
            className="flex w-[clamp(16rem,21vw,22rem)] shrink-0 flex-col border-r bg-shelf"
          >
            <div className="flex h-13 shrink-0 items-center justify-between gap-2 px-5">
              <h2 className="text-sm font-semibold">Transcript</h2>
              <span className="text-xs text-muted-foreground">
                {plural(captions.length, "line")}
              </span>
            </div>
            <div className="min-h-0 flex-1">{props.transcript}</div>
          </aside>
        )}

        <section
          aria-label={reading ? "Meeting brief" : "The drawing"}
          className="@container/meeting relative flex min-w-0 flex-1 flex-col"
        >
          {focused ? (
            <Button
              className="absolute end-4 top-4 z-10 shadow-control"
              size="sm"
              variant="secondary"
              onClick={() => layout.set({ focus: false })}
            >
              <Minimize2Icon /> Exit focus
            </Button>
          ) : (
            <div className="no-scrollbar flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2.5">
              {!safe && mobile && (
                <Sheet
                  open={mobileTranscript}
                  onOpenChange={(mobileTranscript) => layout.set({ mobileTranscript })}
                >
                  <SheetTrigger
                    render={
                      <Button size="icon-sm" variant="ghost" aria-label="Show transcript">
                        <ScrollTextIcon />
                      </Button>
                    }
                  />
                  <SheetContent side="left" className="data-[side=left]:w-[min(90vw,24rem)]">
                    <SheetHeader className="border-b px-5 py-4">
                      <SheetTitle>Transcript</SheetTitle>
                    </SheetHeader>
                    <div className="min-h-0 flex-1">{props.transcript}</div>
                  </SheetContent>
                </Sheet>
              )}
              {!safe && !mobile && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-pressed={showTranscript}
                  title={showTranscript ? "Hide what was said" : "Show what was said"}
                  aria-label={showTranscript ? "Hide what was said" : "Show what was said"}
                  className="aria-pressed:bg-muted aria-pressed:text-highlight"
                  onClick={() => layout.set({ transcript: !showTranscript })}
                >
                  <ScrollTextIcon />
                </Button>
              )}
              {canRead && (
                <SegmentedControl
                  aria-label="Meeting view"
                  value={view}
                  onValueChange={(value) => value && layout.set({ view: value })}
                >
                  <SegmentedControlItem value="brief">
                    <FileTextIcon />
                    Brief
                  </SegmentedControlItem>
                  <SegmentedControlItem value="map">
                    <NetworkIcon />
                    Map
                  </SegmentedControlItem>
                </SegmentedControl>
              )}
              {reading && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title="Focus on the brief"
                  aria-label="Focus on the brief"
                  onClick={() => {
                    clearFocus();
                    openPanel(undefined);
                    layout.set({ focus: true });
                  }}
                >
                  <Maximize2Icon />
                </Button>
              )}
              <span className="ml-auto flex items-center gap-1">
                {live && !silent && occurrence.kind === "meeting" && (
                  <DriftButton starts={() => captions.map((caption) => caption.startedAt)} />
                )}
                {PANELS.filter((item) => !(safe && item.hidden)).map(({ id, label, icon }) => (
                  <Button
                    key={id}
                    title={label}
                    className="@max-2xl/meeting:px-2"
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
                    <span className="@max-2xl/meeting:sr-only">{label}</span>
                    {id === "pencil" && props.inPencil > 0 && (
                      <span className="rounded-md bg-highlight/15 px-1.5 text-xs text-highlight">
                        {props.inPencil}
                      </span>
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
                  <span className="@max-2xl/meeting:sr-only">
                    {safe ? "Safe to share" : "Safe view"}
                  </span>
                </Button>
              </span>
            </div>
          )}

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
            live &&
            (!props.composer || safe) && <div className="min-h-0 flex-1">{props.waiting}</div>
          ) : live ? (
            <div className="min-h-0 flex-1">{props.drawing}</div>
          ) : (
            <>
              <div
                key={reading ? "brief" : "map"}
                data-page=""
                className="min-h-0 flex-1 overflow-y-auto"
              >
                {reading ? (
                  <Brief occurrence={occurrence}>{props.outcomes}</Brief>
                ) : (
                  <>
                    {props.drawing}
                    {mode !== "play" && props.outcomes}
                  </>
                )}
              </div>
              {!focused && <ReplayBar captions={captions} />}
            </>
          )}
          {!safe && props.composer && (
            <div
              className={cn(
                "min-h-0 overflow-y-auto",
                silent ? "stationery grid flex-1 content-center-safe p-4" : "max-h-[48%] shrink-0",
              )}
            >
              {props.composer}
            </div>
          )}
        </section>

        {side && (
          <aside
            aria-label="Details"
            data-private={privatePanel && !props.item ? "" : undefined}
            className={cn(
              "w-[clamp(19rem,23vw,24rem)] max-w-full shrink-0 overflow-y-auto border-l bg-shelf",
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
