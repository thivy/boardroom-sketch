import {
  captionKey,
  headlineOf,
  outcomeOf,
  type Echo,
  type GraphNode,
  type OccurrenceCaption,
  type Outcome,
  type Theme,
} from "@app/contracts";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { cn, vars } from "@app/ui/lib/utils";
import { SpeechIcon, WaypointsIcon } from "@app/ui/components/icons";
import { useMemo, type ReactElement, type ReactNode } from "react";
import { useRecently } from "@app/features/shared/client/clock-store";
import { createStore } from "@app/features/shared/client/create-store";
import {
  FlowDrawing,
  strokesOnPath,
  type FlowPath,
} from "@app/features/shared/client/flow/flow-drawing";
import { plural, shortDay } from "@app/features/shared/client/format";
import { LinkButton } from "@app/features/shared/client/link-button";
import {
  clearFocus,
  focusNode,
  focusPath,
  goToLine,
  useMeetingFocus,
} from "@app/features/shared/client/meeting-focus";
import { openPanel } from "@app/features/shared/client/meeting-panel";
import { usePlayback } from "@app/features/shared/client/playback-store";
import { buildFlow, type FlowItem } from "@app/features/shared/flow/flow-model";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { GraphCanvas } from "@app/features/graph/client/graph-canvas";
import { ThemeReview } from "@app/features/graph/client/theme-review";
import { looseLines } from "@app/features/graph/client/loose-lines";
import {
  useGraph,
  useLatestNews,
  useUnrelated,
  type GraphView,
  type SeriesView,
} from "@app/features/graph/client/use-graph";

const SAYING_MS = 2_600;
/** In a replay the last lines stay loose for a moment, as they did when they were said. */
const REPLAY_LAG = 2;

const view = createStore({
  look: "flow" as "flow" | "graph",
  byTheme: false,
  expanded: new Set<Outcome>() as ReadonlySet<Outcome>,
  /** How tall the finished drawing is, so the page keeps still while a replay fills it again. */
  tall: 0,
});

const noticeHeight = (element: HTMLElement | null) => {
  const tall = element?.offsetHeight ?? 0;
  if (tall > 0 && tall !== view.get().tall) view.set({ tall });
};

const expand = (outcome: Outcome) =>
  view.set((state) => ({ expanded: new Set([...state.expanded, outcome]) }));

/** Puts topics that share a theme under it. Nothing in the graph changes; it is only how it is shown. */
function groupByTheme(nodes: readonly GraphNode[], themes: readonly Theme[]) {
  const themeOf = new Map(
    themes.flatMap((theme) => theme.topics.map((topic) => [topic.topicRoot, theme] as const)),
  );
  const topics = nodes.filter((node) => node.type === "topic");
  const under = new Map(
    topics.flatMap((topic) => {
      const theme = themeOf.get(topic.rootId);
      return theme ? [[topic.id, `theme:${theme.id}`] as const] : [];
    }),
  );
  const heads = [...new Set(under.values())].map((id): GraphNode => ({
    ...topics.find((topic) => under.get(topic.id) === id)!,
    id,
    // Not any one topic, so nothing from an earlier meeting shows through it.
    rootId: id,
    title: themes.find((theme) => `theme:${theme.id}` === id)!.title,
  }));
  return [
    ...heads,
    ...nodes
      .filter((node) => !under.has(node.id))
      .map((node) => ({ ...node, topicId: under.get(node.topicId ?? "") ?? node.topicId })),
  ] as GraphNode[];
}

/** What an old line says as it shows through the page. */
function echoText({ past }: Echo) {
  const day = shortDay(past.startedAt);
  const outcome = outcomeOf(past.status);
  if (past.type === "decision" && outcome === "agreed") return `You decided this on ${day}`;
  if (outcome === "dropped") return `Dropped on ${day}`;
  if (outcome === "contested") return `Contested on ${day}`;
  if (past.type === "question") return `${outcome === "agreed" ? "Answered" : "Asked"} on ${day}`;
  if (past.type === "action") return `${outcome === "agreed" ? "Taken on" : "Left open"} on ${day}`;
  return `Came up on ${day}`;
}

function EchoLine({
  echoes,
  topic,
  occurrenceId,
  meetingId,
  openMeeting,
}: {
  echoes: readonly Echo[];
  topic: GraphNode;
  occurrenceId: number;
  meetingId: string;
  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
}) {
  const unrelated = useUnrelated(occurrenceId);
  const [first] = echoes;
  return (
    <span onClick={(event) => event.stopPropagation()}>
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              className="font-ink max-w-52 truncate rounded-full px-1.5 bg-background/70 text-[14px] leading-4 text-ink/65 italic transition-colors hover:text-ink"
            >
              {echoText(first)}
            </button>
          }
        />
        <PopoverContent className="grid gap-3">
          <PopoverTitle className="text-[13px] font-semibold">
            Earlier, about {topic.title}
          </PopoverTitle>
          <ul className="grid gap-2">
            {echoes.map((echo) => (
              <li key={echo.id}>
                <span
                  className={cn(
                    "font-ink block text-[17px] leading-snug text-ink",
                    outcomeOf(echo.past.status) === "dropped" && "line-through decoration-1",
                  )}
                >
                  {echo.past.title}
                </span>
                <span className="text-xs text-muted-foreground">{echoText(echo)}</span>
              </li>
            ))}
          </ul>
          <span className="flex items-center gap-2">
            <LinkButton size="sm" link={openMeeting(first.past.occurrenceId)}>
              Open that meeting
            </LinkButton>
            <button
              type="button"
              disabled={unrelated.isPending}
              onClick={() =>
                unrelated.mutate({
                  meetingId,
                  a: topic.rootId,
                  b: first.past.topicRoot ?? first.past.rootId,
                })
              }
              className="px-2 text-[13px] text-muted-foreground hover:text-foreground hover:underline"
            >
              Not related
            </button>
          </span>
        </PopoverContent>
      </Popover>
    </span>
  );
}

/** "7 in ink, 3 still in pencil", and for a moment what has just changed. */
function Headline({
  nodes,
  lines,
}: {
  nodes: readonly Pick<GraphNode, "type" | "status" | "origin">[];
  lines: number;
}) {
  const { ink, pencil } = headlineOf(nodes);
  const news = useLatestNews();
  if (nodes.length === 0) {
    return <p className="h-13 text-lg font-medium">{plural(lines, "line")} captured</p>;
  }
  const things = nodes.filter((node) => node.type !== "topic" && node.type !== "entity").length;
  return (
    <div className="min-w-0">
      {ink + pencil === 0 ? (
        <p className="text-lg font-medium">{plural(things, "item")}</p>
      ) : (
        <p className="flex items-baseline gap-2.5 leading-none whitespace-nowrap">
          <span className="text-base font-semibold text-ok">{ink} confirmed</span>
          <button
            type="button"
            onClick={() => openPanel("pencil")}
            disabled={pencil === 0}
            title="Show what is unfinished"
            className="text-sm font-medium text-amber underline-offset-4 enabled:hover:underline"
          >
            {pencil} open
          </button>
        </p>
      )}
      <p
        aria-live="polite"
        className="truncate pt-1 text-[13px] leading-5 text-muted-foreground empty:hidden"
      >
        {news && (
          <span
            key={news.at}
            className={cn(
              "inline-block animate-write",
              news.outcome === "agreed" ? "text-ink" : "text-red-pencil",
            )}
          >
            {news.text}
          </span>
        )}
      </p>
    </div>
  );
}

function ThemeSwitch({ themes, shown }: { themes: readonly Theme[]; shown: ReadonlySet<string> }) {
  const byTheme = view.useStore((state) => state.byTheme);
  const here = themes.filter((theme) => theme.topics.some((topic) => shown.has(topic.topicRoot)));
  if (here.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="font-ink rounded-full border px-3 py-1 text-[14px] text-ink italic hover:bg-secondary"
          >
            {here.length === 1 ? here[0].title : `${here.length} themes`}
          </button>
        }
      />
      <PopoverContent align="end" className="grid w-88 gap-4">
        <PopoverTitle className="text-[13px] font-semibold">
          What these meetings keep coming back to
        </PopoverTitle>
        {here.map((theme) => {
          const meetings = new Set(theme.topics.map((topic) => topic.occurrenceId)).size;
          return (
            <div key={theme.id} className="grid gap-1">
              <p className="font-ink text-xl leading-tight font-medium text-ink">{theme.title}</p>
              <p className="text-[13px]">
                Came up in {meetings} {meetings === 1 ? "meeting" : "meetings"}:{" "}
                {[...new Set(theme.topics.map((topic) => topic.title))].join(", ")}
              </p>
              <p className="text-[13px] text-muted-foreground">{theme.reason}</p>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">
          These are the app&apos;s own conclusions, not something anybody said.
        </p>
        <button
          type="button"
          aria-pressed={byTheme}
          onClick={() => view.set({ byTheme: !byTheme })}
          className="w-fit rounded-full border px-3 py-1 text-[13px] font-medium hover:bg-secondary"
        >
          {byTheme ? "Show the topics again" : "Group the topics by theme"}
        </button>
      </PopoverContent>
    </Popover>
  );
}

export type FlowViewProps = {
  occurrenceId: number;
  captions: readonly OccurrenceCaption[];
  speakers: readonly { key: string; name: string }[];
  graph: GraphView | undefined;
  series: SeriesView | undefined;
  live: boolean;
  /** One voice, thinking aloud. */
  solo: boolean;
  signature?: string | null;
  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  itemExtra?: (item: FlowItem) => ReactNode;
  /** Said over the drawing: what needs a decision, or how the work on it is going. */
  notes?: ReactNode;
  /** The page scrolls, so the drawing takes the height it needs. */
  grows?: boolean;
};

/**
 * The meeting, drawn. Loose pencil comes from the captions the moment they arrive; firm pencil and ink
 * come from the graph, which follows. A replay is the same drawing as it stood earlier.
 */
export function FlowView({
  occurrenceId,
  captions,
  speakers,
  graph: data,
  series,
  live,
  solo,
  signature,
  openMeeting,
  itemExtra,
  notes,
  grows = false,
}: FlowViewProps) {
  const look = view.useStore((state) => state.look);
  const byTheme = view.useStore((state) => state.byTheme);
  const expanded = view.useStore((state) => state.expanded);
  const tall = view.useStore((state) => state.tall);
  const mode = usePlayback((state) => state.mode);
  const at = usePlayback((state) => state.at);
  const progress = usePlayback((state) => state.progress);
  const chosen = useMeetingFocus((state) => state.nodeId);
  const path = useMeetingFocus((state) => state.path);

  const last = captions.at(-1);
  const other = captions.findLast((caption) => last && caption.speakerId !== last.speakerId);
  const lastSaying = useRecently(last?.at, SAYING_MS);
  const otherSaying = useRecently(other?.at, SAYING_MS);

  const graph = data?.graph;
  const replaying = mode !== "off";
  // Another version of the graph has other nodes; what was selected in the last one is not in it.
  const nodeId = graph?.nodes.some((node) => node.id === chosen) ? chosen : undefined;
  const themes = series?.themes;
  const nodes = useMemo(
    () => (byTheme && themes ? groupByTheme(graph?.nodes ?? [], themes) : (graph?.nodes ?? [])),
    [graph, themes, byTheme],
  );

  const { flow, loose } = useMemo(() => {
    const quotes = data?.quotes ?? [];
    const heard = replaying ? captions.filter((caption) => caption.startedAt <= at) : captions;
    const until = !replaying
      ? undefined
      : progress >= 1
        ? at
        : (heard.at(-1 - REPLAY_LAG)?.startedAt ?? 0);
    const understood =
      until === undefined ? quotes : quotes.filter((quote) => quote.saidAt <= until);
    const saying = new Set<string>();
    if (replaying && last && progress < 1) {
      const saidNow = heard.at(-1);
      if (saidNow) saying.add(captionKey(saidNow.sessionId, saidNow.id));
    } else if (live) {
      if (last && lastSaying) saying.add(captionKey(last.sessionId, last.id));
      if (other && otherSaying) saying.add(captionKey(other.sessionId, other.id));
    }
    // Until the graph has loaded nobody knows what is loose, so a finished page draws nothing yet.
    const unread = data !== undefined && nodes.length === 0;
    const loose =
      unread || live || (replaying && progress < 1 && data)
        ? looseLines({
            captions: replaying && !unread ? heard.slice(-REPLAY_LAG - 1) : heard,
            speakers,
            quotes: understood,
            read: replaying ? [] : (data?.live.read ?? []),
            saying,
            whole: unread && !live,
          })
        : [];
    return {
      loose,
      flow: buildFlow({
        nodes,
        quotes,
        speakers,
        until,
        moments: data?.moments,
        talking: [...new Set(loose.filter((line) => !line.passedOver).map((line) => line.speaker))],
      }),
    };
  }, [
    nodes,
    data,
    captions,
    speakers,
    replaying,
    at,
    progress,
    live,
    last,
    other,
    lastSaying,
    otherSaying,
  ]);

  // In a replay the count follows the drawing.
  const standing = replaying
    ? flow.items.map(({ type, status, byHand }) => ({
        type,
        status: status as GraphNode["status"],
        origin: byHand ? ("human" as const) : ("stated" as const),
      }))
    : (graph?.nodes ?? []);

  const echoes = useMemo(
    () => Map.groupBy(series?.echoes ?? [], (echo) => echo.topicRoot),
    [series],
  );
  const topicRoots = useMemo(
    () => new Set(graph?.nodes.filter((node) => node.type === "topic").map((node) => node.rootId)),
    [graph],
  );
  const select = (item: FlowItem) => {
    if (item.id === nodeId) return clearFocus();
    focusNode(item.id);
    // While people are talking the transcript stays with them.
    const first = flow.strokes.find((stroke) => stroke.itemId === item.id);
    if (first && !live) goToLine(first.line);
  };
  const selectPath = (next: FlowPath | undefined) =>
    focusPath(
      next,
      new Set(next ? strokesOnPath(flow.strokes, next).map((stroke) => stroke.line) : []),
    );

  return (
    <section
      aria-label="Flow"
      className={cn("relative flex flex-col", !grows && "h-full min-h-0 overflow-y-auto")}
    >
      {notes && (
        <div className="flex shrink-0 justify-center p-3 empty:hidden">
          <ErrorBoundary label="Analysis controls">{notes}</ErrorBoundary>
        </div>
      )}
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-5 py-3">
        {data && <Headline nodes={standing} lines={captions.length} />}
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
          {!live && !replaying && series && series.occurrences.length > 1 && (
            <ThemeReview key={occurrenceId} occurrenceId={occurrenceId} />
          )}
          {themes && <ThemeSwitch themes={themes} shown={topicRoots} />}
          <SegmentedControl
            aria-label="How to draw it"
            value={look}
            onValueChange={(next) => view.set({ look: next as "flow" | "graph" })}
          >
            <SegmentedControlItem value="flow" title="Who said what, and where it landed">
              <SpeechIcon /> Flow
            </SegmentedControlItem>
            <SegmentedControlItem
              value="graph"
              title="What supports, blocks or answers what"
              disabled={!graph || graph.nodes.length === 0}
            >
              <WaypointsIcon /> Graph
            </SegmentedControlItem>
          </SegmentedControl>
        </div>
      </div>
      <div
        // A new function on every render, so it hears of every change in height.
        ref={(element) => (grows && !replaying ? noticeHeight(element) : undefined)}
        style={vars({ "--replay-height": `${tall}px` })}
        className={cn(
          "ruled relative",
          grows && replaying && "min-h-(--replay-height)",
          grows ? look === "graph" && "h-[68vh]" : "min-h-32 flex-1",
        )}
      >
        <ErrorBoundary
          label={look === "graph" ? "Graph" : "Flow"}
          key={`${look}:${graph?.graphId}`}
        >
          {look === "graph" && graph && graph.nodes.length > 0 ? (
            <GraphCanvas
              graph={graph}
              selectedId={nodeId}
              onSelect={(id) => (id ? focusNode(id) : clearFocus())}
            />
          ) : (
            <FlowDrawing
              flow={flow}
              loose={loose}
              solo={solo}
              grows={grows}
              minHeight={grows ? 540 : undefined}
              selectedId={nodeId}
              path={path}
              expanded={expanded}
              onExpand={expand}
              onSelectItem={select}
              onSelectPath={selectPath}
              onClear={clearFocus}
              signature={signature}
              itemExtra={itemExtra}
              topicExtra={(topic) => {
                const node = nodes.find((item) => item.id === topic.id);
                const heard = node && echoes.get(node.rootId);
                return heard && series ? (
                  <EchoLine
                    echoes={heard}
                    topic={node}
                    occurrenceId={occurrenceId}
                    meetingId={series.meetingId}
                    openMeeting={openMeeting}
                  />
                ) : null;
              }}
            />
          )}
        </ErrorBoundary>
      </div>
    </section>
  );
}

/** Just the latest decision or disagreement, for the strip that stays above Teams. */
export function LatestNews({ occurrenceId }: { occurrenceId: number }) {
  useGraph(occurrenceId, true);
  const news = useLatestNews();
  return news ? (
    <span
      key={news.at}
      role="status"
      className={cn(
        "font-ink absolute inset-0 animate-inked truncate bg-background text-[17px] leading-tight font-medium",
        news.outcome === "agreed" ? "text-ink" : "text-red-pencil",
      )}
    >
      {news.text}
    </span>
  ) : null;
}
