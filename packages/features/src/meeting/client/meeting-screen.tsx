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
import { useIsMobile } from "@app/ui/hooks/use-mobile";
import { cn } from "@app/ui/lib/utils";
import {
  ImagesIcon,
  LoaderCircleIcon,
  MessageSquareTextIcon,
  CircleDashedIcon,
  FileTextIcon,
  NetworkIcon,
  Settings2Icon,
  CalendarDaysIcon,
  UsersIcon,
  ScrollTextIcon,
  ShapesIcon,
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

const closeVisual = () => layout.set({ visual: false });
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
  visualNotes: (onClose: () => void) => ReactNode;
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
  { id: "models", label: "Agent models", icon: <Settings2Icon /> },
  { id: "ideas", label: "Prototypes", icon: <ShapesIcon /> },
  { id: "ask", label: "Ask", icon: <MessageSquareTextIcon /> },
];

function Brief({ occurrence, children }: { occurrence: Occurrence; children: ReactNode }) {
  return (
    <div className="bg-background min-h-full p-3 @lg/meeting:p-6 @4xl/meeting:p-10">
      <article className="mx-auto max-w-[780px] overflow-hidden rounded-panel bg-card p-1.5">
        <div className="rounded-2xl bg-background px-5 py-7 @lg/meeting:px-10">
          <span className="mb-4 grid size-12 place-items-center rounded-xl bg-secondary text-highlight">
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
  const visual = mode === "off" && showVisual;
  const reading =
    mode === "off" && !visual && canRead && (view ? view === "brief" : hasResults || !live);
  const map = !visual && !reading;

  return (
    <div
      data-slot="workspace-panes"
      className="relative flex h-full min-h-0 gap-1.5"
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
          live,
          onEscape: () => {
            if (props.item) clearFocus();
            else if (models) closeModels();
            else if (!panel && visual) closeVisual();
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
              aria-label="What was said"
              className="flex w-[clamp(16rem,21vw,22rem)] shrink-0 flex-col border-r bg-shelf"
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
            <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
              {map && mobile && (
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
                    <div className="min-h-0 flex-1">{transcript}</div>
                  </SheetContent>
                </Sheet>
              )}
              {map && !mobile && (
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
                    }
                  }}
                >
                  {canRead && (
                    <SegmentedControlItem value="brief">
                      <FileTextIcon className="@max-md/meeting:hidden" />
                      Brief
                    </SegmentedControlItem>
                  )}
                  <SegmentedControlItem value="map">
                    <NetworkIcon className="@max-md/meeting:hidden" />
                    Map
                  </SegmentedControlItem>
                  <SegmentedControlItem value="visual">
                    <ImagesIcon className="@max-md/meeting:hidden" />
                    Visual notes
                  </SegmentedControlItem>
                </SegmentedControl>
              )}
              <span className="ml-auto flex flex-wrap items-center gap-1">
                {live && !silent && occurrence.kind === "meeting" && (
                  <DriftButton starts={() => captions.map((caption) => caption.startedAt)} />
                )}
                {PANELS.map(({ id, label, icon }) => (
                  <Button
                    key={id}
                    ref={id === "models" ? modelsTrigger : undefined}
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
                    {(counts[id] ?? 0) > 0 && (
                      <span className="rounded-md bg-highlight/15 px-1.5 text-xs text-highlight">
                        {counts[id]}
                      </span>
                    )}
                  </Button>
                ))}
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
              <div
                key="visual"
                className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
              >
                <ErrorBoundary label="Visual notes" onClose={closeVisual}>
                  {() => props.visualNotes(closeVisual)}
                </ErrorBoundary>
              </div>
            ) : reading ? (
              <div key="brief" className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
                <ErrorBoundary label="Brief">
                  <Brief occurrence={occurrence}>
                    {props.building && (
                      <p role="status" className="pt-4 text-sm text-muted-foreground">
                        Updating brief…
                      </p>
                    )}
                    {!props.hasBrief && props.summary && (
                      <p className="py-6 text-[15px] leading-relaxed">{props.summary}</p>
                    )}
                    {thought && !props.summary && (
                      <section className="grid gap-3 py-6">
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
                    <ErrorBoundary label="Outcomes">{props.outcomes}</ErrorBoundary>
                  </Brief>
                </ErrorBoundary>
              </div>
            ) : silent ? (
              (live || occurrence.kind === "empty") &&
              !props.composer && (
                <div className="min-h-0 flex-1">
                  <ErrorBoundary label="Capture">{props.waiting}</ErrorBoundary>
                </div>
              )
            ) : live ? (
              <div className="min-h-0 flex-1">{drawing}</div>
            ) : (
              <div key="map" className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
                {drawing}
              </div>
            )}
            {props.composer && (
              <div
                className={cn(
                  "min-h-0 overflow-y-auto",
                  silent && !reading && !visual
                    ? "bg-background grid flex-1 content-center-safe p-4"
                    : "max-h-[48%] shrink-0",
                )}
              >
                <ErrorBoundary label="Thought composer" key={recording?.session.id}>
                  {props.composer}
                </ErrorBoundary>
              </div>
            )}
          </section>
        </div>
      </div>
      {modelsVisited && (
        <aside
          aria-label="Agent models"
          hidden={!models}
          className="workspace-pane w-[clamp(22rem,30vw,30rem)] max-w-full shrink-0 overflow-y-auto px-4 [scrollbar-gutter:stable] max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-20 max-xl:shadow-lg"
        >
          <div className="sticky top-0 z-10 mb-3 flex items-center justify-between bg-inherit py-3">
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
        </aside>
      )}
      {side && (
        <aside
          aria-label="Details"
          className={cn(
            "workspace-pane w-[clamp(19rem,23vw,24rem)] max-w-full shrink-0 overflow-y-auto",
            "max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:shadow-lg",
          )}
        >
          {side}
        </aside>
      )}
    </div>
  );
}
