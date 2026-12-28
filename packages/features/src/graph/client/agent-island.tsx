"use client";

import type { BoardEntry, OccurrenceCaption } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  SparklesIcon,
  XIcon,
} from "@app/ui/components/icons";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@app/ui/components/popover";
import { cn } from "@app/ui/lib/utils";
import { useMemo, useRef } from "react";
import { useRecently } from "@app/features/shared/client/clock-store";
import { createStore } from "@app/features/shared/client/create-store";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { plural } from "@app/features/shared/client/format";
import {
  AgentBoard,
  AssignmentLink,
  Role,
  type BoardView,
} from "@app/features/graph/client/agent-board";
import {
  roles,
  summarize,
  useBoard,
  type Summary,
} from "@app/features/graph/client/board-activity";

type Props = {
  occurrenceId: number;
  graphId?: number;
  live: boolean;
  captions: readonly OccurrenceCaption[];
  showLine: (line: string) => void;
};

function Counts({ summary }: { summary: Summary }) {
  return (
    <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
      <span>{summary.working} working</span>
      <span>{summary.queued} queued</span>
      <span>{summary.completed} completed</span>
      <span className={summary.failed.length ? "text-destructive" : undefined}>
        {summary.failed.length} failed
      </span>
    </p>
  );
}

function Activity({
  summary,
  navigate,
}: {
  summary: Summary;
  navigate: (view: BoardView) => void;
}) {
  return (
    <div className="grid gap-2">
      <Button variant="outline" onClick={() => navigate({})}>
        Open Agent Board <ArrowRightIcon />
      </Button>
      {!summary.byRole.size && (
        <p className="py-2 text-sm text-muted-foreground">No assignments yet for this item.</p>
      )}
      {Array.from(summary.byRole, ([role, rows]) => {
        const active = summary.active.get(role);
        const queued = rows.filter((row) => row.state === "queued").length;
        return (
          <Button
            key={role}
            variant="ghost"
            size="auto"
            className="grid w-full grid-cols-[1fr_auto] gap-1 px-2 py-2 text-start whitespace-normal"
            onClick={() => navigate({ role })}
          >
            <Role role={role} />
            <span className="text-xs">{active?.length ?? 0} working</span>
            <span className="col-span-2 line-clamp-2 text-xs font-normal wrap-anywhere text-muted-foreground">
              {active
                ? `${roles[role][2]} · ${active[0].title}`
                : queued
                  ? `${queued} queued`
                  : `${plural(rows.length, "assignment")} · ${rows.at(-1)?.title}`}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

const empty: BoardEntry[] = [];
const failureKey = (entry: BoardEntry) => `${entry.id}:${entry.attempts}:${entry.finished}`;

export function AgentIsland(props: Props) {
  const board = useBoard(props.occurrenceId, props.graphId, props.live);
  return (
    <Island
      key={`${props.occurrenceId}:${board.data?.graphId ?? props.graphId}`}
      {...props}
      board={board}
    />
  );
}

function Island({
  occurrenceId,
  captions,
  showLine,
  board,
}: Props & { board: ReturnType<typeof useBoard> }) {
  const snapshot = board.data;
  const graphId = snapshot?.graphId;
  const rows = snapshot?.entries;
  const entries = useMemo(
    () =>
      graphId && rows
        ? rows.filter((entry) => entry.occurrenceId === occurrenceId && entry.graphId === graphId)
        : empty,
    [rows, graphId, occurrenceId],
  );
  const summary = useMemo(() => summarize(entries), [entries]);
  const ui = useMemo(
    () => createStore({ view: undefined as BoardView | undefined, dismissed: new Set<string>() }),
    [],
  );
  const view = ui.useStore((state) => state.view);
  const dismissed = ui.useStore((state) => state.dismissed);
  const failures = summary.failed.filter((entry) => !dismissed.has(failureKey(entry)));
  const heading = useRef<HTMLHeadingElement>(null);
  const navigate = (view?: BoardView) => {
    ui.set({ view });
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: "nearest" });
  };
  const recent = useRecently(snapshot?.discovery?.at, 5_000);
  const discovery = recent && snapshot?.discovery;
  const news = discovery ? plural(discovery.count, "change") + " accepted" : "";
  const status = board.isError ? "Reconnecting" : board.isPending ? "Connecting" : "";
  const failed = failures.length ? `${failures.length} failed` : "";
  const { working, queued, active } = summary;
  const label = [
    "Agent activity",
    status || news || (working ? `${working} working` : queued ? `${queued} queued` : ""),
    failed,
  ]
    .filter(Boolean)
    .join(", ");
  const latest = entries.findLast((entry) => entry.state === "completed" && entry.accepted > 0);
  return (
    <div className="flex h-11 shrink-0 items-center justify-center border-b px-2">
      <span role="status" className="sr-only">
        {[status, failed, news].filter(Boolean).join(". ")}
      </span>
      <Popover
        onOpenChange={(open) => {
          if (!open) ui.set({ view: undefined });
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant="secondary"
              aria-label={label}
              className="max-w-full shrink gap-2 rounded-full px-3 text-xs tabular-nums motion-reduce:transition-none"
            >
              <SparklesIcon aria-hidden="true" />
              <span className={status || news || working || queued || failed ? "sr-only" : ""}>
                Agent activity
              </span>
              {status ? (
                status
              ) : news ? (
                <span className="truncate">{news}</span>
              ) : working ? (
                <>
                  <span className="shrink-0 sm:order-2">{working} working</span>
                  <span className="hidden min-w-0 gap-3 overflow-hidden sm:flex">
                    {Array.from(active, ([role, rows]) => (
                      <span key={role} className="inline-flex items-center gap-1">
                        <Role role={role} />
                        {working === 1 ? (
                          <span className="truncate">: {roles[role][2]}</span>
                        ) : (
                          `× ${rows.length}`
                        )}
                      </span>
                    ))}
                  </span>
                </>
              ) : queued ? (
                `${queued} queued`
              ) : null}
              {failed && <span className="order-3 shrink-0 text-destructive">{failed}</span>}
              <ChevronDownIcon className="order-4" aria-hidden="true" />
            </Button>
          }
        />
        <PopoverContent
          className={cn(
            "grid gap-3 [scrollbar-gutter:stable] motion-reduce:transition-none",
            view ? (view.selected ? "w-3xl" : "w-6xl") : "w-96",
          )}
        >
          <div className="flex items-center gap-2">
            {view && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={view.selected ? "Back to board" : "Back to activity"}
                onClick={() => navigate(view.selected ? { role: view.role } : undefined)}
              >
                <ArrowLeftIcon />
              </Button>
            )}
            <PopoverTitle ref={heading} tabIndex={-1} className="flex-1 font-semibold">
              {view ? "Agent Board" : "Agent activity"}
            </PopoverTitle>
            <PopoverClose
              render={
                <Button size="icon" variant="ghost" aria-label="Close agent activity">
                  <XIcon />
                </Button>
              }
            />
          </div>
          {status && (
            <p className="text-sm">
              {status}
              {snapshot && " · Showing the last update"}
            </p>
          )}
          {snapshot && <Counts summary={summary} />}
          {view ? (
            <ErrorBoundary key={view.selected ?? view.role ?? "all"} label="Agent Board">
              <AgentBoard
                view={view}
                navigate={navigate}
                entries={entries}
                now={snapshot?.now ?? 0}
                captions={captions}
                showLine={showLine}
              />
            </ErrorBoundary>
          ) : (
            <>
              {!!summary.failed.length && (
                <section>
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <h3 className="font-semibold">Needs attention</h3>
                    {failed && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          ui.set({ dismissed: new Set(summary.failed.map(failureKey)) })
                        }
                      >
                        Dismiss alert
                      </Button>
                    )}
                  </div>
                  {summary.failed.map((entry) => (
                    <AssignmentLink
                      key={entry.id}
                      entry={entry}
                      select={(selected) => navigate({ selected })}
                    />
                  ))}
                </section>
              )}
              {snapshot && <Activity summary={summary} navigate={navigate} />}
              {latest && (
                <Button
                  variant="secondary"
                  onClick={() => navigate({ selected: discovery ? discovery.id : latest.id })}
                >
                  Latest accepted change <ArrowRightIcon />
                </Button>
              )}
            </>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
