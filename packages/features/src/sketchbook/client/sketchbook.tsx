import type { SketchPage } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { Input } from "@app/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon, XIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { AppHeader } from "../../app-header";
import { request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { clockTime, duration, friendlyDay, plural, recordedMs } from "../../shared/client/format";
import { PageDrawing } from "./page-drawing";
import { SearchResults } from "./search-results";

type Link = ReactElement<Record<string, unknown>>;
export type OpenMeeting = (occurrenceId: number) => Link;

const book = createStore({ query: "" });

export function useLibrary() {
  return useQuery({
    queryKey: ["library"],
    queryFn: () => request<SketchPage[]>("/api/library"),
    refetchInterval: (query) =>
      query.state.data?.some((page) => page.occurrence.endedAt === null) ? 5_000 : 30_000,
  });
}

export function standing(page: SketchPage): ReactNode {
  if (!page.hasGraph) {
    return page.occurrence.captionCount === 0 ? "Nothing was captured" : "Transcript only";
  }
  const { ink, pencil } = page.headline;
  if (ink + pencil === 0) {
    const things = Object.values(page.outcomes).reduce((sum, count) => sum + count, 0);
    return plural(things, "item");
  }
  return (
    <>
      <span className="font-medium text-ok">{ink} confirmed</span>
      {pencil > 0 && <span className="text-amber">{pencil} open</span>}
    </>
  );
}

/** One meeting as a page: its drawing, its name, and how finished it is. */
export function PageCard({
  page,
  openMeeting,
  large,
}: {
  page: SketchPage;
  openMeeting: OpenMeeting;
  large?: boolean;
}) {
  const { occurrence } = page;
  const live = occurrence.endedAt === null;
  return cloneElement(
    openMeeting(occurrence.id),
    {
      className: cn(
        "panel-surface lift group flex h-full flex-col overflow-hidden outline-offset-4",
        large && "lg:grid lg:grid-cols-[1fr_1fr] lg:items-center",
      ),
    },
    <>
      <div
        className={cn(
          "relative grid place-items-center overflow-hidden bg-well shadow-well",
          large && "h-full",
        )}
      >
        <PageDrawing
          page={page}
          className={cn(
            "w-full p-3 transition-transform duration-300 ease-snap motion-safe:group-hover:scale-105",
            large ? "h-56" : "h-36",
          )}
        />
        {live && (
          <span className="absolute top-3 left-4 flex items-center gap-2 rounded-full bg-popover/90 px-2.5 py-0.5 text-[13px] font-medium">
            <span className="size-2.5 animate-pulse-soft rounded-full bg-red-pencil" />
            {occurrence.kind === "thought" ? "Thinking aloud" : "Recording now"}
          </span>
        )}
        {page.pocs > 0 && (
          <span className="absolute right-3 bottom-2.5 rounded-full bg-popover/90 px-2.5 py-0.5 text-[12.5px]">
            {plural(page.pocs, "prototype")}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h3
          className={cn(
            "line-clamp-2 font-semibold tracking-tight wrap-anywhere",
            large ? "text-xl" : "text-base",
          )}
        >
          {occurrence.title}
        </h3>
        <p className="text-[13px] text-muted-foreground">
          {friendlyDay(occurrence.startedAt)}, {clockTime(occurrence.startedAt)} ·{" "}
          {duration(recordedMs(occurrence.sessions))}
          {page.inSeries > 1 && ` · one of ${page.inSeries}`}
        </p>
        {large && page.summary && <p className="leading-relaxed text-pretty">{page.summary}</p>}
        <p className="mt-auto flex gap-3 pt-2 text-xs text-muted-foreground">{standing(page)}</p>
      </div>
    </>,
  );
}

/** Pages under the month they belong to once there are enough of them to get lost in. */
function byMonth(pages: SketchPage[]) {
  if (pages.length < 14) return [{ month: "", pages }];
  const month = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
  return [...Map.groupBy(pages, (page) => month.format(page.occurrence.startedAt))].map(
    ([name, group]) => ({ month: name, pages: group }),
  );
}

export type SketchbookProps = {
  openMeeting: OpenMeeting;
  /** The ways to begin: record, think aloud, watch the sample. */
  begin: ReactNode;
  /** The line that turns one sentence into a drawing. */
  thought: (first: boolean) => ReactNode;
};

/** Home: every meeting as a page of one book. An empty book asks for one thought. */
export function Sketchbook({ openMeeting, begin, thought }: SketchbookProps) {
  const query = book.useStore((state) => state.query);
  const library = useLibrary();
  const pages = library.data ?? [];
  const live = pages.filter((page) => page.occurrence.endedAt === null);
  const rest = pages.filter((page) => page.occurrence.endedAt !== null);

  if (library.data && pages.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <AppHeader title="Sketchbook" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid min-h-full max-w-4xl content-center gap-5 px-5 py-10 sm:px-8">
            {thought(true)}
            {begin}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="Sketchbook">
        <label className="field-surface flex h-9 w-[min(48vw,19rem)] items-center gap-2 px-3">
          <SearchIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          <span className="sr-only">Search every meeting</span>
          <Input
            variant="bare"
            type="search"
            value={query}
            placeholder="A person, topic, decision or date"
            onValueChange={(query) => book.set({ query })}
            className="flex-1 text-[13.5px] [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Clear the search"
              onClick={() => book.set({ query: "" })}
            >
              <XIcon className="size-4 text-muted-foreground" />
            </Button>
          )}
        </label>
      </AppHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.trim() ? (
          <SearchResults query={query} openMeeting={openMeeting} />
        ) : (
          <div className="mx-auto grid max-w-6xl gap-8 px-5 pt-8 pb-20 sm:px-8">
            {library.isError && (
              <p role="alert" className="text-sm text-red-pencil">
                {library.error.message}
              </p>
            )}
            {live.map((page) => (
              <PageCard key={page.occurrence.id} page={page} openMeeting={openMeeting} large />
            ))}
            {library.data && (
              <div className="grid gap-5">
                {thought(false)}
                {begin}
              </div>
            )}
            {rest.length === 1 && live.length === 0 ? (
              <PageCard page={rest[0]} openMeeting={openMeeting} large />
            ) : (
              byMonth(rest).map(({ month, pages: group }) => (
                <section key={month} aria-label={month || "Meetings"} className="grid gap-6">
                  {group.length > 0 && (
                    <h2 className="text-lg font-semibold tracking-tight">
                      {month || "Recent meetings"}
                    </h2>
                  )}
                  <ul className="grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
                    {group.map((page) => (
                      <li key={page.occurrence.id}>
                        <PageCard page={page} openMeeting={openMeeting} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
