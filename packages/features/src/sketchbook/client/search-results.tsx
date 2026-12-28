import type { SearchHit } from "@app/contracts";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import { Input } from "@app/ui/components/input";
import { Kbd } from "@app/ui/components/kbd";
import { cn } from "@app/ui/lib/utils";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon, XIcon } from "@app/ui/components/icons";
import { cloneElement, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createStore } from "@app/features/shared/client/create-store";
import { request } from "@app/features/shared/client/api-request";
import { friendlyDay, plural } from "@app/features/shared/client/format";
import { requestDestination } from "@app/features/shared/client/meeting-focus";
import {
  sessionIcons,
  useLibrary,
  type OpenMeeting,
} from "@app/features/sketchbook/client/sketchbook";

const finder = createStore({ query: "", open: false });
export const useLibrarySearchOpen = () => finder.useStore((state) => state.open);

function navigateResults(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
  const { key, target } = event;
  if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Enter") return;
  const input = event.currentTarget.querySelector<HTMLInputElement>("#library-search");
  const links = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>("[data-results] a")];
  if (key === "Enter") {
    if (target !== input) return;
    event.preventDefault();
    links[0]?.click();
    return;
  }
  const current = links.findIndex((link) => link === target);
  if (current < 0 && target !== input) return;
  event.preventDefault();
  const next =
    key === "ArrowDown" ? current + 1 : target === input ? links.length - 1 : current - 1;
  (links[next] ?? input)?.focus();
}

function shortcut(element: HTMLElement | null) {
  if (!element) return;
  function key(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      !(event.ctrlKey || event.metaKey) ||
      event.key.toLowerCase() !== "k"
    )
      return;
    if (document.querySelector('[role="dialog"][data-open],[role="alertdialog"][data-open]'))
      return;
    event.preventDefault();
    finder.set({ open: true, query: "" });
  }
  window.addEventListener("keydown", key);
  return () => window.removeEventListener("keydown", key);
}

function Recent({ openMeeting }: { openMeeting: OpenMeeting }) {
  const library = useLibrary();
  const pages = library.data?.slice(0, 6) ?? [];
  return (
    <div className="grid grid-cols-1 gap-1 p-3">
      <h3 className="section-label px-3 py-1">
        {pages.length ? "Recently recorded" : "Search by person, topic, decision or date"}
      </h3>
      {pages.map(({ occurrence }) => {
        const Icon = sessionIcons[occurrence.kind];
        return cloneElement(
          openMeeting(occurrence.id),
          {
            key: occurrence.id,
            className:
              "flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-muted focus-visible:bg-muted",
          },
          <>
            <Icon className="shrink-0 text-highlight" />
            <span className="flex-1 truncate">{occurrence.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {friendlyDay(occurrence.startedAt)}
            </span>
          </>,
        );
      })}
    </div>
  );
}

export function LibrarySearch({
  openMeeting,
  visual,
}: {
  openMeeting: OpenMeeting;
  visual: (query: string) => ReactNode[];
}) {
  const open = useLibrarySearchOpen();
  const query = finder.useStore((state) => state.query);
  return (
    <Dialog open={open} onOpenChange={(open) => finder.set({ open, query: "" })}>
      <DialogTrigger
        ref={shortcut}
        aria-label="Search workspace"
        aria-keyshortcuts="Control+k Meta+k"
        className="w-full min-w-0 gap-2.5 rounded-full border-0 bg-well px-3.5 text-[13px] font-normal text-muted-foreground transition-colors hover:bg-control-hover hover:text-foreground"
      >
        <SearchIcon />
        <span className="flex-1 truncate text-start">
          Search<span className="max-sm:hidden"> meetings, notes, decisions…</span>
        </span>
        <Kbd aria-hidden="true" className="hidden sm:inline-flex">
          Ctrl / ⌘ K
        </Kbd>
      </DialogTrigger>
      <DialogContent
        scrollable={false}
        initialFocus="#library-search"
        onKeyDown={navigateResults}
        className="top-[12vh] max-h-[75dvh] max-w-xl translate-y-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:p-0"
      >
        <DialogTitle className="sr-only">Search library</DialogTitle>
        <div className="flex items-center gap-3 bg-well px-5 py-4">
          <SearchIcon className="size-5 text-muted-foreground" />
          <Input
            variant="bare"
            id="library-search"
            aria-label="Search library"
            className="min-w-0 flex-1"
            placeholder="Search meetings, visual notes and pins…"
            value={query}
            onValueChange={(query) => finder.set({ query })}
          />
          <DialogClose
            aria-label="Close search"
            className="size-8 shrink-0 rounded-full border-0 bg-transparent p-0 hover:bg-muted"
          >
            <XIcon className="size-4" />
          </DialogClose>
        </div>
        <ScrollArea
          data-results=""
          key={query}
          aria-label="Search results"
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a"))
              finder.set({ open: false });
          }}
        >
          {query.trim() ? (
            <SearchResults query={query} openMeeting={openMeeting} visual={visual(query)} />
          ) : (
            <Recent openMeeting={openMeeting} />
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

const KINDS: { kind: SearchHit["kind"]; label: string }[] = [
  { kind: "meeting", label: "Meetings" },
  { kind: "person", label: "People" },
  { kind: "decision", label: "Decisions" },
  { kind: "action", label: "Actions" },
  { kind: "topic", label: "Topics" },
  { kind: "item", label: "Said and noted" },
  { kind: "poc", label: "Prototypes" },
  { kind: "line", label: "Word for word" },
];

function Marked({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-[color-mix(in_srgb,var(--ink)_20%,transparent)] text-inherit">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  );
}

/** Everything that matches, by what it is. Opening one goes to the exact place. */
export function SearchResults({
  query,
  openMeeting,
  visual,
}: {
  query: string;
  openMeeting: OpenMeeting;
  visual: ReactNode[];
}) {
  const wanted = query.trim();
  const search = useQuery({
    queryKey: ["library", "search", wanted],
    queryFn: () => request<SearchHit[]>(`/api/library/search?q=${encodeURIComponent(wanted)}`),
  });
  const hits = search.data ?? [];
  return (
    <div className="grid grid-cols-1 gap-4 px-6 py-4 wrap-anywhere" aria-busy={search.isFetching}>
      {search.isPending && <p role="status">Searching…</p>}
      {search.isError && (
        <p role="alert" className="text-destructive">
          {search.error.message}
        </p>
      )}
      <p role="status" className="sr-only">
        {plural(hits.length + visual.length, "result")}
      </p>
      {visual.length > 0 && (
        <section className="grid gap-1">
          <h2 className="section-label">Visual notes</h2>
          {visual}
        </section>
      )}
      {search.data && hits.length === 0 && !visual.length && (
        <p className="py-7 text-center text-sm wrap-anywhere text-muted-foreground">
          No results for “{wanted}”
        </p>
      )}
      {KINDS.map(({ kind, label }) => {
        const found = hits.filter((hit) => hit.kind === kind).slice(0, 12);
        if (found.length === 0) return null;
        return (
          <section key={kind} className="grid gap-2">
            <h2 className="section-label">{label}</h2>
            <ul className="grid">
              {found.map((hit, index) => (
                <li
                  key={
                    hit.nodeId ?? `${hit.occurrenceId}:${hit.sessionId}:${hit.captionId ?? index}`
                  }
                >
                  {cloneElement(
                    openMeeting(hit.occurrenceId),
                    {
                      className:
                        "grid gap-0.5 rounded-lg px-3 py-2 -mx-3 hover:bg-muted focus-visible:bg-muted",
                      onClick: (event: React.MouseEvent) => {
                        if (!event.ctrlKey && !event.metaKey && !event.shiftKey)
                          requestDestination(
                            hit.occurrenceId,
                            hit.nodeId,
                            hit.captionId ? `${hit.sessionId}:${hit.captionId}` : undefined,
                          );
                      },
                    },
                    <>
                      <span
                        className={cn(
                          "line-clamp-2 text-sm leading-snug wrap-anywhere",
                          kind === "decision" && "font-semibold",
                        )}
                      >
                        <Marked
                          text={kind === "meeting" ? hit.occurrenceTitle : hit.text}
                          query={wanted}
                        />
                      </span>
                      <span className="text-[13px] text-muted-foreground">
                        {kind === "meeting" ? (
                          hit.text
                        ) : (
                          <>
                            {hit.occurrenceTitle}, {friendlyDay(hit.startedAt)}
                          </>
                        )}
                      </span>
                    </>,
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
