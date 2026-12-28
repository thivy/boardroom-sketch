import type { LibraryBatch, LibraryEntry, SketchPage } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { Skeleton } from "@app/ui/components/skeleton";
import { cn } from "@app/ui/lib/utils";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRightIcon,
  AudioLinesIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  FileTextIcon,
  LayoutGridIcon,
  ListIcon,
  MicIcon,
  ShapesIcon,
} from "@app/ui/components/icons";
import { cloneElement, type ReactElement } from "react";
import { request } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";
import {
  clockTime,
  duration,
  friendlyDay,
  plural,
  shortDay,
} from "@app/features/shared/client/format";
import { PageDrawing } from "@app/features/sketchbook/client/page-drawing";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";

export type OpenMeeting = (occurrenceId: number) => ReactElement<Record<string, unknown>>;
const book = createStore({ layout: "grid", filter: "all" });

export function useLibrary(scope: "recent" | "connections" = "recent") {
  return useQuery({
    queryKey: ["library", scope],
    queryFn: ({ signal }) => request<LibraryEntry[]>(`/api/library?view=${scope}`, { signal }),
    staleTime: 5000,
    refetchInterval: (query) =>
      query.state.data?.some((page) => page.occurrence.endedAt === null) ? 5_000 : 30_000,
  });
}

function Status({ page }: { page: SketchPage }) {
  if (page.occurrence.kind === "empty") return "Empty item";
  const { ink, pencil } = page.headline;
  if (!page.hasGraph) return page.captionCount ? "Transcript only" : "No transcript";
  if (!ink && !pencil) return plural(page.itemCount, "item");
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
  const Icon =
    occurrence.kind === "empty"
      ? FileTextIcon
      : occurrence.kind === "thought"
        ? MicIcon
        : AudioLinesIcon;
  return (
    <div className="relative h-40 overflow-hidden rounded-panel border bg-secondary px-[9%] pt-5">
      <div className="relative h-48 overflow-hidden border bg-card p-4 text-card-foreground">
        <div className="flex items-center gap-2 border-b pb-2">
          <Icon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate text-[12px] font-semibold tracking-tight">
            {occurrence.title}
          </span>
        </div>
        {page.strokes.length > 0 ? (
          <PageDrawing
            page={page}
            className="mt-1 h-24 w-full [--ink:#4d6390] [--graphite:#727886]"
          />
        ) : summary || decisions.length ? (
          <div className="mt-2.5 grid gap-2 text-[10px] leading-[1.55] text-muted-foreground">
            {summary && <p className="line-clamp-3">{summary}</p>}
            {[...new Set(decisions)].slice(0, 2).map((title) => (
              <p key={title} className="flex gap-1.5">
                <CheckCircle2Icon className="mt-0.5 size-3 shrink-0 text-ok" />
                {title}
              </p>
            ))}
          </div>
        ) : (
          <div className="mt-5 grid justify-items-center gap-2 text-[11px] text-muted-foreground">
            <Icon className="size-7" />
            {occurrence.kind === "empty" ? "Ready to start" : plural(page.captionCount, "line")}
          </div>
        )}
        {!!topics.length && (
          <p className="mt-2 truncate text-[10px] font-medium text-muted-foreground">
            {topics.join("   ·   ")}
          </p>
        )}
      </div>
      {page.pocs > 0 && (
        <span className="absolute end-2 bottom-2 flex items-center gap-1 rounded-control border bg-card px-2 py-1 text-[11px] font-medium text-foreground">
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
        "group/page min-w-0 rounded-control no-underline outline-offset-2",
        list
          ? "flex items-center gap-3 px-3 py-3.5 transition-colors hover:bg-muted"
          : "block h-full",
        live && "bg-highlight/10",
      ),
    },
    <>
      {list ? (
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground">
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
          {occurrence.kind !== "empty" && <span>· {duration(page.durationMs)}</span>}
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
];

export function SessionLibrary({ openMeeting }: { openMeeting: OpenMeeting }) {
  const layout = book.useStore((state) => state.layout);
  const filter = book.useStore((state) => state.filter);
  const library = useInfiniteQuery({
    queryKey: ["library", "pages", layout, filter],
    initialPageParam: null as LibraryBatch["next"],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ view: layout });
      if (filter !== "all") params.set("kind", filter);
      if (pageParam) params.set("before", `${pageParam.startedAt}:${pageParam.id}`);
      return request<LibraryBatch>(`/api/library?${params}`, { signal });
    },
    getNextPageParam: (last) => last.next,
    staleTime: 5000,
    refetchInterval: (query) => {
      const batches = query.state.data?.pages;
      if (batches?.[0]?.pages.some((page) => page.occurrence.endedAt === null)) return 5000;
      // TanStack refetches every loaded batch, not just the first one.
      return batches && batches.length > 1 ? false : 30000;
    },
  });
  const pages = library.data?.pages.flatMap((batch) => batch.pages) ?? [];
  const total = library.data?.pages[0].total ?? 0;
  const live = pages.filter((page) => page.occurrence.endedAt === null);
  const rest = pages.filter(({ occurrence }) => occurrence.endedAt !== null);
  const groups = Map.groupBy(rest, ({ occurrence }) =>
    total < 14 ? "" : month.format(occurrence.startedAt),
  );
  const card = (page: SketchPage, list: boolean) => (
    <li key={page.occurrence.id} className="min-w-0">
      <ErrorBoundary
        key={layout}
        label="Workspace item"
        data={page}
        refresh={() => void library.refetch()}
      >
        <PageCard page={page} openMeeting={openMeeting} list={list} />
      </ErrorBoundary>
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight">
          Sessions
          {(!!pages.length || filter !== "all") && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {total}
            </span>
          )}
        </h2>
        {(!!pages.length || filter !== "all" || layout !== "grid" || library.isPending) && (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <SegmentedControl
              aria-label="Session type"
              value={filter}
              onValueChange={(value) => value && book.set({ filter: value })}
            >
              {choices.map(({ value, label }) => (
                <SegmentedControlItem key={value} value={value} className="max-sm:px-2">
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <SegmentedControl
              aria-label="Library layout"
              value={layout}
              onValueChange={(value) => value && book.set({ layout: value })}
            >
              <SegmentedControlItem value="grid" title="Grid" className="size-7 flex-none p-0">
                <LayoutGridIcon />
                <span className="sr-only">Grid</span>
              </SegmentedControlItem>
              <SegmentedControlItem value="list" title="List" className="size-7 flex-none p-0">
                <ListIcon />
                <span className="sr-only">List</span>
              </SegmentedControlItem>
            </SegmentedControl>
          </div>
        )}
      </div>
      {library.isPending && <Skeleton className="h-40" />}
      {library.data && !rest.length && (!live.length || filter !== "all") && (
        <div className="grid justify-items-center gap-2 py-12 text-center">
          <span
            className="mb-3 grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground"
            aria-hidden="true"
          >
            <AudioLinesIcon className="size-6" />
          </span>
          <h3 className="text-lg font-semibold tracking-tight">
            {filter === "all"
              ? "Your library starts here"
              : filter === "thought"
                ? "No saved thoughts"
                : "No saved meetings"}
          </h3>
          <p className="max-w-sm text-[13px] text-muted-foreground">
            Finished sessions appear here with their transcript, decisions and open questions.
          </p>
        </div>
      )}
      {[...groups].map(([name, items]) => (
        <section key={name} aria-label={name || "Saved sessions"} className="grid min-w-0 gap-3">
          {name && <h3 className="section-label">{name}</h3>}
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
      {library.hasNextPage && (
        <Button
          variant="outline"
          className="justify-self-center"
          disabled={library.isFetching}
          onClick={() => void library.fetchNextPage()}
          ref={(element) => {
            if (
              !element ||
              library.isFetching ||
              library.isFetchNextPageError ||
              typeof IntersectionObserver === "undefined"
            )
              return;
            const observer = new IntersectionObserver(
              ([entry]) => {
                if (!entry.isIntersecting) return;
                observer.disconnect();
                void library.fetchNextPage();
              },
              { rootMargin: "240px" },
            );
            observer.observe(element);
            return () => observer.disconnect();
          }}
        >
          {library.isFetchingNextPage ? "Loading…" : "Load more sessions"}
        </Button>
      )}
    </div>
  );
}
