import type { ActiveRecording, Occurrence, OccurrenceCaption, SessionEnd } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { IconTooltip } from "@app/ui/components/tooltip";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@app/ui/components/sheet";
import { useIsMobile } from "@app/ui/hooks/use-mobile";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { cn } from "@app/ui/lib/utils";
import {
  AgentModelsIcon,
  AskIcon,
  BriefIcon,
  CalendarDaysIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  Clock3Icon,
  LoaderCircleIcon,
  MapIcon,
  PrototypeIcon,
  TranscriptIcon,
  UsersIcon,
  VisualNoteIcon,
  XIcon,
} from "@app/ui/components/icons";
import { useRef, type ReactElement, type ReactNode } from "react";
import { AppHeader } from "@app/features/app-header";
import { useRecently } from "@app/features/shared/client/clock-store";
import { createStore } from "@app/features/shared/client/create-store";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import {
  clockTime,
  duration,
  friendlyDay,
  plural,
  recordedMs,
} from "@app/features/shared/client/format";
import {
  arrive,
  clearFocus,
  useDestination,
  useMeetingFocus,
} from "@app/features/shared/client/meeting-focus";
import {
  openPanel,
  togglePanel,
  useMeetingPanel,
  type MeetingPanel,
} from "@app/features/shared/client/meeting-panel";
import { stopPlayback, usePlayback } from "@app/features/shared/client/playback-store";
import { EndNotice } from "@app/features/meeting/client/end-notice";
import { MeetingMenu } from "@app/features/meeting/client/meeting-menu";
import { MeetingTitle } from "@app/features/meeting/client/meeting-title";
import {
  DriftBanner,
  DriftButton,
  listenForDrift,
  ReplayButton,
} from "@app/features/meeting/client/replay";

const layout = createStore({
  transcript: true,
  mobileTranscript: false,
  view: undefined as "brief" | "map" | undefined,
  visual: false,
});

const focusClose = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });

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
  prototypeCount: number;
  /** The other occurrences of its series, newest first. */
  series: readonly { id: number; title: string; startedAt: number }[];

  recordingBar: ReactNode;
  transcript: ReactNode;
  drawing: ReactNode;
  /** Shown in place of the drawing until somebody speaks. */
  waiting: ReactNode;
  /** Current decisions, actions and open items, shown only in Brief. */
  outcomes: ReactNode;
  hasBrief: boolean;
  summary?: string;
  building: boolean;
  /** The selected item, when there is one. */
  item: ReactNode;
  panels: Record<
    Exclude<MeetingPanel, "models">,
    (options: { wrappingUp: boolean; onClose: () => void }) => ReactNode
  >;
  /** Where somebody thinking aloud writes. */
  composer?: ReactNode;
  versions?: ReactNode;
  agentModels: ReactNode;
  visualNotes: ReactNode;
  leaveNote?: () => void;
  agentActivity?: ReactNode;
  /** Other meetings that are being recorded at the same time. */
  alsoLive?: ReactNode;

  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  /** Go to another occurrence, after this one was split, joined or deleted. */
  onMoved: (occurrenceId: number | undefined) => void;
  /** Teams is not connected, so recording has to start from its own page. */
  onReconnect: () => void;
};

const PANELS: { id: MeetingPanel; label: string; icon: ReactNode }[] = [
  { id: "pencil", label: "Open items", icon: <CircleDashedIcon /> },
  { id: "models", label: "Agent models", icon: <AgentModelsIcon /> },
  { id: "ideas", label: "Prototypes", icon: <PrototypeIcon /> },
  { id: "ask", label: "Ask", icon: <AskIcon /> },
];

function ViewItem({
  value,
  label,
  children,
}: {
  value: "brief" | "map" | "visual";
  label: string;
  children: ReactNode;
}) {
  return (
    <IconTooltip label={label}>
      <SegmentedControlItem value={value} className="size-9 flex-none px-0">
        {children}
        <span className="sr-only">{label}</span>
      </SegmentedControlItem>
    </IconTooltip>
  );
}

function Brief({
  occurrence,
  summary,
  children,
}: {
  occurrence: Occurrence;
  summary?: string;
  children: ReactNode;
}) {
  const { speakers, startedAt, sessions } = occurrence;
  return (
    <article className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-7 px-5 pt-5 pb-16 @lg/meeting:px-8 @4xl/meeting:px-12 @4xl/meeting:pt-8">
      <header className="grid min-w-0 gap-3">
        <h2 className="text-balance font-serif text-2xl leading-tight font-semibold tracking-tight wrap-anywhere @lg/meeting:text-[32px]">
          {occurrence.title}
        </h2>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <CalendarDaysIcon className="size-4" />
            {friendlyDay(startedAt)}, {clockTime(startedAt)}
          </span>
          <span className="inline-flex items-center gap-2">
            <Clock3Icon className="size-4" />
            {duration(recordedMs(sessions))}
          </span>
          {speakers.length > 0 && (
            <Popover>
              <PopoverTrigger className="-mx-2 h-7 gap-2 rounded-full border-0 bg-transparent px-2 text-[13px] font-normal text-muted-foreground hover:bg-muted hover:text-foreground">
                <UsersIcon className="size-4" />
                {plural(speakers.length, "speaker")}
                <ChevronDownIcon className="size-3.5" />
              </PopoverTrigger>
              <PopoverContent className="w-64">
                <PopoverTitle>Speakers</PopoverTitle>
                <ul className="grid gap-2 text-sm wrap-anywhere">
                  {speakers.map(({ key, name }) => (
                    <li key={key}>{name || "Unknown speaker"}</li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          )}
        </div>
        {summary && (
          <p className="mt-2 max-w-[76ch] text-[15px] leading-[1.7] text-pretty wrap-anywhere @lg/meeting:text-base">
            {summary}
          </p>
        )}
      </header>
      {children}
    </article>
  );
}

/** One meeting: its transcript, its drawing, and everything that came of it, on one page. */
export function MeetingScreen(props: MeetingScreenProps) {
  const { occurrence, captions, recording, ended } = props;
  const showTranscript = layout.useStore((state) => state.transcript);
  const view = layout.useStore((state) => state.view);
  const showVisual = layout.useStore((state) => state.visual);
  const mobile = useIsMobile();
  const mobileTranscript = layout.useStore((state) => state.mobileTranscript);
  const target = useDestination((state) => state.target);
  const lineRequest = useMeetingFocus((state) => state.goTo?.nonce);
  const lastRequest = useRef(lineRequest);
  const open = useMeetingPanel((state) => state.open);
  const answeredAt = useMeetingPanel((state) => state.answeredAt);
  const wrappingUpAt = useMeetingFocus((state) => state.wrappingUpAt);
  const selectedId = useMeetingFocus((state) => state.nodeId);
  const modelsVisited = useMeetingPanel((state) => state.modelsVisited);
  const transcriptEntrance = useEntrance("left");
  const modelsEntrance = useEntrance("right", open === "models" && !props.item);
  const sideEntrance = useEntrance("right", props.item ? "item" : open);
  const viewEntrance = useEntrance("fade");
  const modelsTrigger = useRef<HTMLButtonElement>(null);
  const mode = usePlayback((state) => state.mode);
  const leaving = useRecently(wrappingUpAt, WRAP_UP_MS);
  const live = recording !== undefined;
  const counts: Partial<Record<MeetingPanel, number>> = {
    pencil: props.inPencil,
    ideas: props.prototypeCount,
  };

  if (props.error && !occurrence) {
    return (
      <div className="flex h-full flex-col">
        <AppHeader title="Meeting" />
        <div
          role="alert"
          className="grid flex-1 place-content-center justify-items-center gap-2 p-8 text-center"
        >
          <p className="font-serif text-4xl tracking-tight">This page is not here</p>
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
  const models = panel === "models" && !props.item;
  const closeModels = () => {
    openPanel(undefined);
    modelsTrigger.current?.focus();
  };
  const side = props.item ? (
    <ErrorBoundary label="Item details" key={selectedId} onClose={clearFocus}>
      {props.item}
    </ErrorBoundary>
  ) : panel && panel !== "models" ? (
    <ErrorBoundary
      label={PANELS.find((p) => p.id === panel)?.label ?? "Details"}
      key={panel}
      onClose={() => openPanel(undefined)}
    >
      {() => props.panels[panel]({ wrappingUp, onClose: () => openPanel(undefined) })}
    </ErrorBoundary>
  ) : null;
  const transcript = <ErrorBoundary label="Transcript">{props.transcript}</ErrorBoundary>;
  const drawing = <ErrorBoundary label="Map">{props.drawing}</ErrorBoundary>;
  const silent = captions.length === 0;
  const thought = occurrence.kind === "thought";
  const hasResults = props.hasBrief || !!props.summary;
  const canRead = thought ? live || !silent : hasResults;
  const visual = mode === "off" && (showVisual || !!props.leaveNote);
  const closeVisual = () => {
    layout.set({ visual: false });
    props.leaveNote?.();
  };
  const reading =
    mode === "off" && !visual && canRead && (view ? view === "brief" : hasResults || !live);
  const map = !visual && !reading;

  return (
    <div
      data-slot="workspace-panes"
      className="relative flex h-full min-h-0 gap-2"
      ref={(element) => {
        if (!element) return;
        if (target?.occurrenceId === occurrence.id) {
          openPanel(undefined);
          layout.set({ visual: !!target.visual });
          arrive(occurrence.id);
        }
        if (lineRequest !== lastRequest.current) {
          lastRequest.current = lineRequest;
          if (!map || !showTranscript || mobile) {
            layout.set({ view: "map", visual: false, transcript: true, mobileTranscript: mobile });
          }
        }
        return listenForDrift({
          starts: () => captions.map((caption) => caption.startedAt),
          live: live && !props.leaveNote,
          onEscape: () => {
            if (props.item) clearFocus();
            else if (models) closeModels();
            else if (!panel && visual && !props.leaveNote) closeVisual();
            else openPanel(undefined);
          },
        });
      }}
    >
      <div className="workspace-pane @container/pane flex flex-1 flex-col">
        <AppHeader
          center={
            props.agentActivity && (
              <ErrorBoundary label="Agent activity">{props.agentActivity}</ErrorBoundary>
            )
          }
          title={
            <ErrorBoundary label="Title">
              <MeetingTitle occurrence={occurrence} />
            </ErrorBoundary>
          }
        >
          <ErrorBoundary label="Other recordings">{props.alsoLive}</ErrorBoundary>
          {live ? (
            <ErrorBoundary label="Recording controls" key={recording.session.id}>
              {props.recordingBar}
            </ErrorBoundary>
          ) : (
            <>
              <span className="text-xs text-muted-foreground @max-4xl/pane:hidden">
                {friendlyDay(occurrence.startedAt)} ·{" "}
                {occurrence.kind === "empty"
                  ? "Empty item"
                  : duration(recordedMs(occurrence.sessions))}
              </span>
              <ErrorBoundary label="Versions">{props.versions}</ErrorBoundary>
            </>
          )}
          <ErrorBoundary label="Meeting menu">
            <MeetingMenu
              occurrence={occurrence}
              series={props.series}
              live={live}
              openMeeting={props.openMeeting}
              onMoved={props.onMoved}
            />
          </ErrorBoundary>
        </AppHeader>

        <div className="relative flex min-h-0 flex-1">
          {map && showTranscript && !mobile && (
            <aside
              ref={transcriptEntrance}
              aria-label="What was said"
              className="my-2 ms-2 flex w-[clamp(16rem,21vw,22rem)] shrink-0 flex-col rounded-panel bg-shelf"
            >
              <div className="flex h-13 shrink-0 items-center justify-between gap-2 px-5">
                <h2 className="text-sm font-semibold">Transcript</h2>
                <span className="text-xs text-muted-foreground">
                  {plural(captions.length, "line")}
                </span>
              </div>
              <div className="min-h-0 flex-1">{transcript}</div>
            </aside>
          )}

          <section
            aria-label={
              visual
                ? "Visual notes"
                : reading
                  ? thought
                    ? "Thought brief"
                    : "Meeting brief"
                  : "The drawing"
            }
            className="@container/meeting relative flex min-w-0 flex-1 flex-col"
          >
            <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 px-4 py-2">
              {map && mobile && (
                <Sheet
                  open={mobileTranscript}
                  onOpenChange={(mobileTranscript) => layout.set({ mobileTranscript })}
                >
                  <IconTooltip label="Show transcript">
                    <SheetTrigger
                      render={
                        <Button size="icon" variant="ghost">
                          <TranscriptIcon />
                        </Button>
                      }
                    />
                  </IconTooltip>
                  <SheetContent side="left" className="data-[side=left]:w-[min(90vw,24rem)]">
                    <SheetHeader className="px-5 py-4">
                      <SheetTitle>Transcript</SheetTitle>
                    </SheetHeader>
                    <div className="min-h-0 flex-1">{transcript}</div>
                  </SheetContent>
                </Sheet>
              )}
              {map && !mobile && (
                <IconTooltip label={showTranscript ? "Hide transcript" : "Show transcript"}>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-pressed={showTranscript}
                    className="aria-pressed:bg-muted aria-pressed:text-highlight"
                    onClick={() => layout.set({ transcript: !showTranscript })}
                  >
                    <TranscriptIcon />
                  </Button>
                </IconTooltip>
              )}
              {map && !live && !silent && (
                <ErrorBoundary label="Replay">
                  <ReplayButton
                    captions={captions}
                    onStart={() => layout.set({ transcript: true, mobileTranscript: mobile })}
                  />
                </ErrorBoundary>
              )}
              {mode !== "drift" && (
                <SegmentedControl
                  aria-label={thought ? "Thought view" : "Meeting view"}
                  value={visual ? "visual" : reading ? "brief" : "map"}
                  onValueChange={(value) => {
                    if (mode === "play" && (value === "brief" || value === "visual"))
                      stopPlayback();
                    if (value === "visual") {
                      clearFocus();
                      openPanel(undefined);
                      layout.set({ visual: true });
                    } else if (value === "brief" || value === "map") {
                      layout.set({ view: value, visual: false });
                      props.leaveNote?.();
                    }
                  }}
                >
                  {canRead && (
                    <ViewItem value="brief" label="Brief">
                      <BriefIcon />
                    </ViewItem>
                  )}
                  <ViewItem value="map" label="Map">
                    <MapIcon />
                  </ViewItem>
                  <ViewItem value="visual" label="Visual notes">
                    <VisualNoteIcon />
                  </ViewItem>
                </SegmentedControl>
              )}
              <span className="ml-auto flex flex-wrap items-center gap-1">
                {live && !silent && occurrence.kind === "meeting" && (
                  <DriftButton starts={() => captions.map((caption) => caption.startedAt)} />
                )}
                {PANELS.map(({ id, label, icon }) => {
                  const count = counts[id] ?? 0;
                  const pressed = panel === id && !props.item;
                  return (
                    <IconTooltip key={id} label={count > 0 ? `${label} (${count})` : label}>
                      <Button
                        ref={id === "models" ? modelsTrigger : undefined}
                        size="icon"
                        className={count > 0 ? "w-auto gap-1.5 px-2" : undefined}
                        variant={pressed ? "secondary" : "ghost"}
                        aria-pressed={pressed}
                        onClick={() => {
                          clearFocus();
                          if (wrappingUp && open === undefined && id === "pencil")
                            openPanel(undefined);
                          else togglePanel(id);
                        }}
                      >
                        {icon}
                        {count > 0 && (
                          <span className="rounded-md bg-highlight/15 px-1.5 text-xs text-highlight tabular-nums">
                            {count}
                          </span>
                        )}
                      </Button>
                    </IconTooltip>
                  );
                })}
              </span>
            </div>

            {!live && occurrence.kind !== "empty" && (
              <ErrorBoundary label="Recording status">
                <EndNotice
                  occurrence={occurrence}
                  ended={ended}
                  lines={captions.length}
                  onMoved={props.onMoved}
                  onReconnect={props.onReconnect}
                />
              </ErrorBoundary>
            )}
            {mode === "drift" && (
              <ErrorBoundary label="Replay status">
                <DriftBanner />
              </ErrorBoundary>
            )}

            {visual ? (
              <ScrollArea
                key="visual"
                ref={viewEntrance}
                className="flex-1"
                contentClassName={props.leaveNote ? "h-full" : undefined}
                aria-label="Visual notes"
              >
                <ErrorBoundary label="Visual notes" onClose={closeVisual}>
                  {props.visualNotes}
                </ErrorBoundary>
              </ScrollArea>
            ) : reading ? (
              <ScrollArea key="brief" ref={viewEntrance} className="flex-1" aria-label="Brief">
                <ErrorBoundary label="Brief">
                  <Brief occurrence={occurrence} summary={props.summary}>
                    {props.building && (
                      <p
                        role="status"
                        className="flex items-center gap-2 text-sm text-muted-foreground"
                      >
                        <LoaderCircleIcon className="size-4 animate-spin" />
                        Updating brief…
                      </p>
                    )}
                    <ErrorBoundary label="Outcomes">{props.outcomes}</ErrorBoundary>
                    {thought && !props.summary && (
                      <section className="grid max-w-prose gap-3">
                        <h3 className="text-sm font-semibold">Your thoughts</h3>
                        {silent && (
                          <p className="text-muted-foreground">
                            Speak or type below to start your brief.
                          </p>
                        )}
                        {captions.map((line) => (
                          <p
                            key={`${line.sessionId}:${line.id}`}
                            className="text-[15px] leading-relaxed whitespace-pre-wrap wrap-anywhere"
                          >
                            {line.text}
                          </p>
                        ))}
                      </section>
                    )}
                  </Brief>
                </ErrorBoundary>
              </ScrollArea>
            ) : silent ? (
              (live || occurrence.kind === "empty") &&
              !props.composer && (
                <div className="min-h-0 flex-1">
                  <ErrorBoundary label="Capture">{props.waiting}</ErrorBoundary>
                </div>
              )
            ) : (
              <ScrollArea
                key="map"
                className="flex-1"
                contentClassName={live ? "h-full" : undefined}
                aria-label="Map"
              >
                {drawing}
              </ScrollArea>
            )}
            {props.composer && (
              <ScrollArea
                aria-label="Thought composer"
                className={
                  silent && map ? "flex-1 bg-background" : "flex max-h-[48%] shrink-0 flex-col"
                }
                contentClassName={
                  silent && map ? "grid min-h-full content-center-safe p-4" : undefined
                }
              >
                <ErrorBoundary label="Thought composer" key={recording?.session.id}>
                  {props.composer}
                </ErrorBoundary>
              </ScrollArea>
            )}
          </section>
        </div>
      </div>
      {modelsVisited && (
        <aside
          ref={modelsEntrance}
          aria-label="Agent models"
          hidden={!models}
          className="workspace-pane w-[clamp(22rem,30vw,30rem)] max-w-full shrink-0 max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-20 max-xl:shadow-float"
        >
          <ScrollArea className="h-full" contentClassName="px-4" aria-label="Agent model settings">
            <div className="sticky-surface sticky top-0 z-10 mb-3 flex min-h-14 items-center justify-between py-3">
              <h2 className="text-base font-semibold">Agent models</h2>
              <Button
                ref={models ? focusClose : undefined}
                size="icon-sm"
                variant="ghost"
                aria-label="Close agent models"
                onClick={closeModels}
              >
                <XIcon />
              </Button>
            </div>
            <ErrorBoundary label="Agent models">{props.agentModels}</ErrorBoundary>
          </ScrollArea>
        </aside>
      )}
      {side && (
        <aside
          ref={sideEntrance}
          aria-label="Details"
          className={cn(
            "workspace-pane w-[clamp(19rem,23vw,24rem)] max-w-full shrink-0",
            "max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:shadow-float",
          )}
        >
          {panel === "ask" && !props.item ? (
            side
          ) : (
            <ScrollArea className="h-full" aria-label="Meeting details">
              {side}
            </ScrollArea>
          )}
        </aside>
      )}
    </div>
  );
}
