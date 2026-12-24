import type { SketchPage } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { Skeleton } from "@app/ui/components/skeleton";
import { cn } from "@app/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRightIcon,
  AudioLinesIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  FileTextIcon,
  LayoutGridIcon,
  ListIcon,
  LockKeyholeIcon,
  MicIcon,
  ShapesIcon,
  XIcon,
} from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import {
  clockTime,
  duration,
  friendlyDay,
  plural,
  recordedMs,
  shortDay,
} from "../../shared/client/format";
import { PageDrawing } from "./page-drawing";

export type OpenMeeting = (occurrenceId: number) => ReactElement<Record<string, unknown>>;
const book = createStore({ layout: "grid", filter: "all" });

export function useLibrary() {
  return useQuery({
    queryKey: ["library"],
    queryFn: () => request<SketchPage[]>("/api/library"),
    refetchInterval: (query) =>
      query.state.data?.some((page) => page.occurrence.endedAt === null) ? 5_000 : 30_000,
  });
}

const covers = [
  "from-[#c6dbff] to-[#d5cbff]",
  "from-[#c2eceb] to-[#bedbec]",
  "from-[#f3cdba] to-[#f9e3bb]",
  "from-[#ebcdf2] to-[#ccc8ef]",
  "from-[#ccdcb7] to-[#d9eee0]",
];

function Status({ page }: { page: SketchPage }) {
  const { ink, pencil } = page.headline;
  if (!page.hasGraph) return page.occurrence.captionCount ? "Transcript only" : "No transcript";
  if (!ink && !pencil)
    return plural(
      Object.values(page.outcomes).reduce((n, v) => n + v, 0),
      "item",
    );
  return (
    <>
      <span className="inline-flex items-center gap-1.5">
        <CheckCircle2Icon className="size-3.5 text-ok" />
        {ink} confirmed
      </span>
      {pencil > 0 && (
        <span className="inline-flex items-center gap-1.5">
          <CircleDashedIcon className="size-3.5 text-amber" />
          {pencil} open
        </span>
      )}
    </>
  );
}

/** The preview is built only from the saved page, not a second transcript request. */
function Preview({ page }: { page: SketchPage }) {
  const { occurrence, topics, decisions, summary } = page;
  const Icon = occurrence.kind === "thought" ? MicIcon : AudioLinesIcon;
  return (
    <div
      className={cn(
        "relative h-40 overflow-hidden rounded-[11px] bg-linear-to-br px-[9%] pt-5 shadow-well",
        covers[occurrence.id % covers.length],
      )}
    >
      <div className="relative h-48 overflow-hidden rounded-t-lg bg-white p-4 text-[#232836] shadow-[0_4px_18px_#25233829] transition-transform duration-300 ease-snap motion-safe:group-hover/page:-translate-y-1">
        <div className="flex items-center gap-2 border-b border-black/10 pb-2">
          <Icon className="size-3.5 shrink-0 text-[#5071ac]" />
          <span className="truncate text-[12px] font-semibold tracking-tight">
            {occurrence.title}
          </span>
        </div>
        {page.strokes.length > 0 && (decisions.length > 1 || !summary) ? (
          <PageDrawing
            page={page}
            className="mt-1 h-24 w-full [--ink:#4d6390] [--graphite:#727886]"
          />
        ) : summary || decisions.length ? (
          <div className="mt-2.5 grid gap-2 text-[10px] leading-[1.55] text-[#535764]">
            {summary && <p className="line-clamp-3">{summary}</p>}
            {[...new Set(decisions)].slice(0, 2).map((title) => (
              <p key={title} className="flex gap-1.5">
                <CheckCircle2Icon className="mt-0.5 size-3 shrink-0 text-[#31826f]" />
                {title}
              </p>
            ))}
          </div>
        ) : (
          <div className="mt-5 grid justify-items-center gap-2 text-[11px] text-[#535764]">
            <Icon className="size-7" />
            {plural(occurrence.captionCount, "line")}
          </div>
        )}
        {!!topics.length && (
          <p className="mt-2 truncate text-[10px] font-medium text-[#5168a0]">
            {topics.join("   ·   ")}
          </p>
        )}
      </div>
      {page.pocs > 0 && (
        <span className="absolute end-2 bottom-2 flex items-center gap-1 rounded-md bg-white/95 px-2 py-1 text-[11px] font-medium text-[#353b50] shadow-control">
          <ShapesIcon className="size-3" />
          {plural(page.pocs, "prototype")}
        </span>
      )}
    </div>
  );
}

function PageCard({
  page,
  openMeeting,
  list = false,
}: {
  page: SketchPage;
  openMeeting: OpenMeeting;
  list?: boolean;
}) {
  const { occurrence, inSeries } = page;
  const live = occurrence.endedAt === null;
  const Icon = occurrence.kind === "thought" ? MicIcon : FileTextIcon;
  return cloneElement(
    openMeeting(occurrence.id),
    {
      className: cn(
        "group/page min-w-0 rounded-xl outline-offset-2",
        list
          ? "flex items-center gap-3 px-3 py-3.5 transition-colors hover:bg-muted"
          : "block h-full",
        live && "bg-highlight/10",
      ),
    },
    <>
      {list ? (
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-[10px] bg-linear-to-br text-[#2d3851]",
            covers[occurrence.id % covers.length],
          )}
        >
          <Icon className="size-5" />
        </span>
      ) : (
        <div aria-hidden="true">
          <Preview page={page} />
        </div>
      )}
      <div
        className={cn("grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1", !list && "px-1 pt-3")}
      >
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold tracking-[-0.015em]">
          {live && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-highlight">
              <span className="size-1.5 animate-pulse-soft rounded-full bg-red-pencil" />
              {occurrence.kind === "meeting" ? "Recording" : "In progress"}
            </span>
          )}
          {occurrence.confidential && (
            <LockKeyholeIcon aria-label="Confidential" className="size-3.5 shrink-0" />
          )}
          <span className="truncate" title={occurrence.title}>
            {occurrence.title}
          </span>
        </h3>
        <p
          className="flex flex-wrap gap-x-1 text-xs text-muted-foreground"
          title={`${friendlyDay(occurrence.startedAt)}, ${clockTime(occurrence.startedAt)}`}
        >
          <span>
            {list ? friendlyDay(occurrence.startedAt) : shortDay(occurrence.startedAt)},{" "}
            {clockTime(occurrence.startedAt)}
          </span>
          <span>· {duration(recordedMs(occurrence.sessions))}</span>
          {inSeries > 1 && <span className={cn(!list && "sr-only")}>· Series of {inSeries}</span>}
        </p>
        {!list && page.pocs > 0 && (
          <span className="sr-only">{plural(page.pocs, "prototype")}</span>
        )}
        <span
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground",
            list ? "@2xl/library:hidden" : "pt-1",
          )}
        >
          <Status page={page} />
          {list && page.pocs > 0 && <span>{plural(page.pocs, "prototype")}</span>}
        </span>
      </div>
      {list && (
        <>
          {page.pocs > 0 && (
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground @2xl/library:flex">
              <ShapesIcon className="size-3.5" />
              {plural(page.pocs, "prototype")}
            </span>
          )}
          <span className="hidden w-48 gap-3 text-xs text-muted-foreground @2xl/library:flex">
            <Status page={page} />
          </span>
          <ArrowUpRightIcon className="size-4 text-muted-foreground transition-transform motion-safe:group-hover/page:translate-x-0.5" />
        </>
      )}
    </>,
  );
}

const month = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const choices = [
  { value: "all", label: "All" },
  { value: "meeting", label: "Meetings" },
  { value: "thought", label: "Thoughts" },
  { value: "visual", label: "Visual notes" },
];

type LibraryProps = {
  openMeeting: OpenMeeting;
} & (
  | { folders: ReactNode; folder?: never; visuals?: never; visualError?: never }
  | {
      folders?: never;
      folder: { ids: readonly number[]; onRemove: (id: number) => void };
      visuals?: { count: number; render: (list: boolean, filtering: boolean) => ReactNode };
      visualError?: string;
    }
);

export function SessionLibrary({
  openMeeting,
  folders,
  folder,
  visuals,
  visualError,
}: LibraryProps) {
  const layout = book.useStore((state) => state.layout);
  const filter = book.useStore((state) =>
    !visuals && state.filter === "visual" ? "all" : state.filter,
  );
  const library = useLibrary();
  const wanted = folder && new Set(folder.ids);
  const all = library.data ?? [];
  const pages = wanted ? all.filter(({ occurrence }) => wanted.has(occurrence.id)) : all;
  const live = pages.filter((page) => page.occurrence.endedAt === null);
  const rest = pages.filter(
    ({ occurrence }) =>
      occurrence.endedAt !== null && (filter === "all" || filter === occurrence.kind),
  );
  const groups = Map.groupBy(rest, ({ occurrence }) =>
    rest.length < 14 ? "" : month.format(occurrence.startedAt),
  );
  const showVisual = filter === "visual" || (filter === "all" && !!visuals?.count);
  const total = pages.length + (visuals?.count ?? 0);
  const count = rest.length + (showVisual ? (visuals?.count ?? 0) : 0);
  const card = (page: SketchPage, list: boolean) => (
    <li
      key={page.occurrence.id}
      className={cn("group/entry relative min-w-0", folder && list && "pe-9")}
    >
      <PageCard page={page} openMeeting={openMeeting} list={list} />
      {folder && (
        <Button
          size="icon-xs"
          variant="secondary"
          aria-label={`Remove ${page.occurrence.title} from this folder`}
          title="Remove from folder"
          className={cn(
            "absolute pointer-fine:opacity-0 group-hover/entry:opacity-100 focus-visible:opacity-100",
            list ? "end-1 top-1/2 -translate-y-1/2" : "end-2.5 top-2.5",
          )}
          onClick={() => folder.onRemove(page.occurrence.id)}
        >
          <XIcon />
        </Button>
      )}
    </li>
  );
  return (
    <div className="@container/library grid grid-cols-[minmax(0,1fr)] gap-6">
      {library.isError && (
        <p role="alert" className="text-destructive">
          {library.error.message}
        </p>
      )}
      {!!live.length && (
        <ul aria-label="Live sessions" className="grid gap-2">
          {live.map((page) => card(page, true))}
        </ul>
      )}
      {folders}
      {visualError && (
        <p role="alert" className="text-sm text-destructive">
          {visualError}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight">
          {folder ? "In this folder" : "Library"}
          {!!total && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
        </h2>
        {!!total && (
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              aria-label="Session type"
              value={filter}
              onValueChange={(value) => value && book.set({ filter: value })}
            >
              {choices
                .filter((c) => visuals || c.value !== "visual")
                .map(({ value, label }) => (
                  <SegmentedControlItem key={value} value={value} className="px-2.5 text-xs">
                    {label}
                  </SegmentedControlItem>
                ))}
            </SegmentedControl>
            <SegmentedControl
              aria-label="Library layout"
              value={layout}
              onValueChange={(value) => value && book.set({ layout: value })}
            >
              <SegmentedControlItem value="grid" title="Grid" className="px-2.5">
                <LayoutGridIcon />
                <span className="sr-only">Grid</span>
              </SegmentedControlItem>
              <SegmentedControlItem value="list" title="List" className="px-2.5">
                <ListIcon />
                <span className="sr-only">List</span>
              </SegmentedControlItem>
            </SegmentedControl>
          </div>
        )}
      </div>
      {library.isPending && <Skeleton className="h-40" />}
      {showVisual && visuals?.render(layout === "list", filter === "visual")}
      {library.data && !rest.length && !showVisual && (!live.length || filter !== "all") && (
        <div className="grid justify-items-center gap-2 py-12 text-center">
          <span className="relative mb-4 h-20 w-24" aria-hidden="true">
            <span className="absolute inset-y-1 start-3 w-14 -rotate-12 rounded-md border border-white/40 bg-[#b2c2fc] shadow-lg" />
            <span className="absolute inset-y-1 end-3 grid w-14 rotate-12 place-items-center rounded-md border border-white/40 bg-linear-to-br from-[#f3f8ff] to-[#badfff] text-[#3468b2] shadow-lg">
              <AudioLinesIcon className="size-7" />
            </span>
          </span>
          <h3 className="text-lg font-semibold tracking-tight">
            {filter === "all"
              ? "Your library starts here"
              : filter === "thought"
                ? "No saved thoughts"
                : "No saved meetings"}
          </h3>
          <p className="max-w-sm text-[13px] text-muted-foreground">
            {folder
              ? "Choose Add sessions to include more meetings or thoughts from your workspace."
              : "Finished sessions appear here with their transcript, decisions and open questions."}
          </p>
        </div>
      )}
      {[...groups].map(([name, items]) => (
        <section key={name} aria-label={name || "Saved sessions"} className="grid min-w-0 gap-3">
          {(name || showVisual) && (
            <h3 className="section-label">{name || "Meetings and thoughts"}</h3>
          )}
          <ul
            className={
              layout === "list"
                ? "divide-y border-y"
                : "grid gap-x-5 gap-y-8 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]"
            }
          >
            {items.map((page) => card(page, layout === "list"))}
          </ul>
        </section>
      ))}
    </div>
  );
}
