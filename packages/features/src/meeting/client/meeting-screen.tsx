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
  Maximize2Icon,
  Minimize2Icon,
  UsersIcon,
  ScrollTextIcon,
  ShapesIcon,
} from "@app/ui/components/icons";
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
import { EndNotice } from "./end-notice";
import { MeetingMenu } from "./meeting-menu";
import { MeetingTitle } from "./meeting-title";
import { DriftBanner, DriftButton, listenForDrift, ReplayBar } from "./replay";

const layout = createStore({
  transcript: true,
  mobileTranscript: false,
  view: undefined as string | undefined,
  modelsVisited: false,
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
  thoughtSummary?: string;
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
  agentModels?: ReactNode;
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
  { id: "visual", label: "Visual notes", icon: <ImagesIcon /> },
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
  const modelsVisited = layout.useStore((state) => state.modelsVisited);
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
    (panel ? props.panels[panel]({ wrappingUp, onClose: () => openPanel(undefined) }) : null);
  const silent = captions.length === 0;
  const thought = occurrence.kind === "thought";
  const canRead =
    mode === "off" &&
    (thought ? live || !silent : !silent && !live && props.hasBrief && !props.building);
  const models = mode === "off" && view === "models" && !!props.agentModels;
  const reading = canRead && (view ?? (live ? "map" : "brief")) === "brief";
  const focused = reading && !live && focus && !side;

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
          {props.alsoLive}
          {live ? (
            props.recordingBar
          ) : (
            <>
              <span className="text-xs text-muted-foreground max-lg:hidden">
                {friendlyDay(occurrence.startedAt)} · {duration(recordedMs(occurrence.sessions))}
                {occurrence.confidential && " · Confidential"}
              </span>
              {props.versions}
            </>
          )}
          <MeetingMenu
            occurrence={occurrence}
            series={props.series}
            live={live}
            openMeeting={props.openMeeting}
            onMoved={props.onMoved}
          />
        </AppHeader>
      )}

      <div className="relative flex min-h-0 flex-1">
        {showTranscript && !mobile && !focused && (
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
            <div className="min-h-0 flex-1">{props.transcript}</div>
          </aside>
        )}

        <section
          aria-label={
            models
              ? "Agent models"
              : reading
                ? thought
                  ? "Thought brief"
                  : "Meeting brief"
                : "The drawing"
          }
          className="@container/meeting relative flex min-w-0 flex-1 flex-col"
        >
          {focused ? (
            <Button
              className="absolute end-4 top-4 z-10"
              size="sm"
              variant="secondary"
              onClick={() => layout.set({ focus: false })}
            >
              <Minimize2Icon /> Exit focus
            </Button>
          ) : (
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2.5">
              {mobile && (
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
              {!mobile && (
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
              {(canRead || (props.agentModels && mode === "off")) && (
                <SegmentedControl
                  aria-label={thought ? "Thought view" : "Meeting view"}
                  value={models ? "models" : reading ? "brief" : "map"}
                  onValueChange={(value) => {
                    if (!value) return;
                    if (value === "models") {
                      clearFocus();
                      openPanel(undefined);
                    }
                    layout.set({ view: value, modelsVisited: modelsVisited || value === "models" });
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
                  {props.agentModels && (
                    <SegmentedControlItem value="models">
                      <Settings2Icon className="@max-md/meeting:hidden" />
                      Agent models
                    </SegmentedControlItem>
                  )}
                </SegmentedControl>
              )}
              {reading && !live && (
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
                {PANELS.map(({ id, label, icon }) => (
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

          {modelsVisited && (
            <div hidden={!models} className="min-h-0 flex-1 overflow-y-auto px-3 @lg/meeting:px-6">
              <div className="mx-auto max-w-3xl pt-4">{props.agentModels}</div>
            </div>
          )}
          {models ? null : reading ? (
            <div key="brief" data-page="" className="min-h-0 flex-1 overflow-y-auto">
              <Brief occurrence={occurrence}>
                {thought && !props.hasBrief && props.thoughtSummary && (
                  <p className="py-6 text-[15px] leading-relaxed">{props.thoughtSummary}</p>
                )}
                {thought && !props.thoughtSummary && (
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
                {props.outcomes}
              </Brief>
            </div>
          ) : silent ? (
            live && !props.composer && <div className="min-h-0 flex-1">{props.waiting}</div>
          ) : live ? (
            <div className="min-h-0 flex-1">{props.drawing}</div>
          ) : (
            <div key="map" data-page="" className="min-h-0 flex-1 overflow-y-auto">
              {props.drawing}
              {mode !== "play" && props.outcomes}
            </div>
          )}
          {!models && !live && !silent && !focused && <ReplayBar captions={captions} />}
          {props.composer && (
            <div
              className={cn(
                "min-h-0 overflow-y-auto",
                silent && !reading && !models
                  ? "bg-background grid flex-1 content-center-safe p-4"
                  : "max-h-[48%] shrink-0",
              )}
            >
              {props.composer}
            </div>
          )}
        </section>

        {side && (
          <aside
            aria-label="Details"
            className={cn(
              "w-[clamp(19rem,23vw,24rem)] max-w-full shrink-0 overflow-y-auto border-l bg-shelf",
              "max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:bg-popover",
            )}
          >
            {side}
          </aside>
        )}
      </div>
    </div>
  );
}
