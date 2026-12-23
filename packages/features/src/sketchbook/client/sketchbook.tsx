import type { SketchPage } from "@app/contracts";
import { cn } from "@app/ui/lib/utils";
import { Input } from "@app/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon, XIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { AppHeader } from "../../app-header";
import { request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { clockTime, duration, friendlyDay, plural, recordedMs } from "../../shared/client/format";
import { Underline } from "../../shared/client/sketch/scribble";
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

/** "7 in ink, 3 still in pencil", or how a page stands when nobody has asked for more. */
export function standing(page: SketchPage): ReactNode {
  if (!page.hasGraph) {
    return page.occurrence.captionCount === 0 ? (
      "Nothing was captured"
    ) : (
      <span className="font-pencil text-[19px] leading-none">still in loose pencil</span>
    );
  }
  const { ink, pencil } = page.headline;
  if (ink + pencil === 0) {
    const things = Object.values(page.outcomes).reduce((sum, count) => sum + count, 0);
    return (
      <span className="font-pencil text-[20px] leading-none">
        {plural(things, "thing")} on the page
      </span>
    );
  }
  return (
    <>
      <span className="font-ink text-[16px] font-medium text-ink">{ink} in ink</span>
      {pencil > 0 && (
        <span className="font-pencil text-[20px] leading-none">, {pencil} still in pencil</span>
      )}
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
        "group block rounded-[1.4rem] outline-offset-4",
        large && "grid items-center gap-x-10 gap-y-4 lg:grid-cols-[1.6fr_1fr]",
      ),
    },
    <>
      <div
        className={cn(
          "ruled relative overflow-hidden rounded-[1.4rem] border bg-card/70 transition-[translate,box-shadow,background-color] duration-300 group-hover:-translate-y-1 group-hover:bg-card group-hover:shadow-lg",
          !page.hasGraph && "border-dashed",
          live && "border-solid border-red-pencil/60",
        )}
      >
        <PageDrawing page={page} className="w-full p-3" />
        {live && (
          <span className="absolute top-3 left-4 flex items-center gap-2 rounded-full bg-popover/90 px-2.5 py-0.5 text-[13px] font-medium">
            <span className="size-2.5 animate-pulse-soft rounded-full bg-red-pencil" />
            {occurrence.kind === "thought" ? "Listening now" : "Recording now"}
          </span>
        )}
        {page.pocs > 0 && (
          <span className="absolute right-3 bottom-2.5 rounded-full bg-popover/90 px-2.5 py-0.5 text-[12.5px]">
            {plural(page.pocs, "prototype")}
          </span>
        )}
      </div>
      <div className={cn("grid gap-0.5 px-1.5", large ? "gap-2" : "pt-3")}>
        <h3
          className={cn(
            page.headline.ink > 0 ? "font-ink font-medium text-ink" : "font-pencil",
            large
              ? page.headline.ink > 0
                ? "text-[40px]"
                : "text-[46px]"
              : page.headline.ink > 0
                ? "text-[20px]"
                : "text-[25px]",
            "line-clamp-3 leading-[1.1] text-balance",
          )}
        >
          {occurrence.title}
        </h3>
        <p className="text-[13px] text-muted-foreground">
          {friendlyDay(occurrence.startedAt)}, {clockTime(occurrence.startedAt)} ·{" "}
          {duration(recordedMs(occurrence.sessions))}
          {page.inSeries > 1 && ` · one of ${page.inSeries}`}
        </p>
        <p className="min-h-6">{standing(page)}</p>
        {large && page.summary && (
          <p className="font-ink text-[18px] leading-normal text-pretty">{page.summary}</p>
        )}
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
        <AppHeader />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid min-h-full max-w-4xl content-center gap-16 px-8 py-12">
            {thought(true)}
            {begin}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader>
        <label className="flex h-9 w-72 items-center gap-2 rounded-full border bg-card/60 px-3.5 focus-within:border-ring">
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
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => book.set({ query: "" })}
            >
              <XIcon className="size-4 text-muted-foreground" />
            </button>
          )}
        </label>
      </AppHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.trim() ? (
          <SearchResults query={query} openMeeting={openMeeting} />
        ) : (
          <div className="mx-auto grid max-w-6xl gap-12 px-8 pt-8 pb-20">
            {library.isError && (
              <p role="alert" className="text-sm text-red-pencil">
                {library.error.message}
              </p>
            )}
            {live.map((page) => (
              <PageCard key={page.occurrence.id} page={page} openMeeting={openMeeting} large />
            ))}
            {library.data && (
              <div className="grid gap-9">
                {thought(false)}
                {begin}
              </div>
            )}
            {rest.length === 1 && live.length === 0 ? (
              <PageCard page={rest[0]} openMeeting={openMeeting} large />
            ) : (
              byMonth(rest).map(({ month, pages: group }) => (
                <section key={month} aria-label={month || "Meetings"} className="grid gap-6">
                  {month && (
                    <h2 className="w-fit">
                      <span className="font-ink text-2xl font-medium text-ink">{month}</span>
                      <Underline seed={month} className="h-1.5 opacity-50" />
                    </h2>
                  )}
                  <ul className="grid gap-x-7 gap-y-10 [grid-template-columns:repeat(auto-fill,minmax(17rem,1fr))]">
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
