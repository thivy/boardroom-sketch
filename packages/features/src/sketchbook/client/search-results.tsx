import type { SearchHit } from "@app/contracts";
import { cn } from "@app/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { cloneElement } from "react";
import { request } from "../../shared/client/api-request";
import { friendlyDay, plural } from "../../shared/client/format";
import { focusNode, goToLine } from "../../shared/client/meeting-focus";
import type { OpenMeeting } from "./sketchbook";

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
export function SearchResults({ query, openMeeting }: { query: string; openMeeting: OpenMeeting }) {
  const wanted = query.trim();
  const search = useQuery({
    queryKey: ["library", "search", wanted],
    queryFn: () => request<SearchHit[]>(`/api/library/search?q=${encodeURIComponent(wanted)}`),
    placeholderData: (before) => before,
  });
  const hits = search.data ?? [];
  return (
    <div className="mx-auto grid max-w-3xl gap-9 px-8 pt-8 pb-20" aria-busy={search.isFetching}>
      <p role="status" className="sr-only">
        {plural(hits.length, "result")}
      </p>
      {search.data && hits.length === 0 && (
        <p className="font-pencil pt-10 text-center text-3xl">Nothing about “{wanted}” yet</p>
      )}
      {KINDS.map(({ kind, label }) => {
        const found = hits.filter((hit) => hit.kind === kind).slice(0, 12);
        if (found.length === 0) return null;
        return (
          <section key={kind} className="grid gap-2">
            <h2 className="text-[13px] font-semibold">{label}</h2>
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
                      className: "grid gap-0.5 rounded-2xl px-3 py-2 -mx-3 hover:bg-secondary/70",
                      onClick: () => {
                        if (hit.nodeId) focusNode(hit.nodeId);
                        if (hit.captionId) goToLine(`${hit.sessionId}:${hit.captionId}`);
                      },
                    },
                    <>
                      <span
                        className={cn(
                          kind === "decision"
                            ? "font-ink text-[18px] font-medium text-ink"
                            : kind === "line"
                              ? "text-[15px]"
                              : "font-pencil text-[23px] leading-tight",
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
