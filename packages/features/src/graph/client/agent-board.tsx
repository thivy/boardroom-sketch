"use client";

import {
  captionKey,
  type BoardEntry,
  type BoardRole,
  type OccurrenceCaption,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { ArrowRightIcon, RefreshCwIcon } from "@app/ui/components/icons";
import { PopoverClose } from "@app/ui/components/popover";
import { cn } from "@app/ui/lib/utils";
import { plural } from "@app/features/shared/client/format";
import { lanes, roles, useRetry } from "@app/features/graph/client/board-activity";

export type BoardView = { role?: BoardRole; selected?: number };
type Navigate = (view: BoardView) => void;
type Select = (selected: number) => void;

const cardKey = (entry: BoardEntry) =>
  JSON.stringify([entry.sessionId, entry.card, entry.revision, roles[entry.role][3]]);

export function Role({ role }: { role: BoardRole }) {
  const [name, Icon] = roles[role];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon aria-hidden="true" className="size-4" />
      {name}
    </span>
  );
}

export function AssignmentLink({ entry, select }: { entry: BoardEntry; select: Select }) {
  return (
    <Button
      variant="ghost"
      size="auto"
      aria-label={`${roles[entry.role][0]}: ${entry.title}, ${entry.state}`}
      className="flex w-full flex-wrap justify-start gap-x-2 gap-y-1 px-2 py-2 text-start text-xs whitespace-normal wrap-anywhere"
      onClick={() => select(entry.id)}
    >
      <Role role={entry.role} />
      <span className="min-w-0 flex-1 basis-24">{entry.title}</span>
      <span className={cn("text-muted-foreground", entry.state === "failed" && "text-destructive")}>
        {entry.state}
      </span>
      <ArrowRightIcon aria-hidden="true" />
    </Button>
  );
}

function Retry({ entry }: { entry: BoardEntry }) {
  const retry = useRetry(entry.occurrenceId);
  return (
    <div className="grid justify-items-start gap-2 rounded-lg bg-destructive/10 p-3">
      <p>{entry.error || "This assignment failed."}</p>
      <Button
        variant="outline"
        disabled={retry.isPending}
        focusableWhenDisabled
        onClick={() => retry.mutate(entry.id)}
      >
        <RefreshCwIcon /> Retry {roles[entry.role][0]}
      </Button>
      {retry.error && <p role="alert">{retry.error.message}</p>}
    </div>
  );
}

function Sources({
  entry,
  captions,
  showLine,
}: Pick<BoardProps, "captions" | "showLine"> & { entry: BoardEntry }) {
  if (!entry.evidence.length) return null;
  const lines = new Map(captions.map((line) => [captionKey(line.sessionId, line.id), line]));
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">Source turns</h3>
      {entry.evidence.map((source, index) => {
        const key = entry.lines?.[index];
        const line = key && lines.get(key);
        return line ? (
          <PopoverClose
            key={key}
            render={
              <Button
                title="Show it in the transcript"
                variant="secondary"
                size="auto"
                className="justify-start py-2 text-start whitespace-normal"
                onClick={() => showLine(captionKey(line.sessionId, line.id))}
              >
                {line.speaker}: “{line.text}”
              </Button>
            }
          />
        ) : (
          <blockquote className="border-s-2 ps-3" key={key ?? source}>
            {source}
          </blockquote>
        );
      })}
    </section>
  );
}

type BoardProps = {
  entries: BoardEntry[];
  captions: readonly OccurrenceCaption[];
  showLine: (line: string) => void;
  now: number;
};

function Detail({
  entries,
  captions,
  showLine,
  now,
  entry,
  select,
}: BoardProps & { entry: BoardEntry; select: Select }) {
  const parent = entries.find((row) => row.id === entry.parent);
  const children = entries.filter((row) => row.parent === entry.id);
  const peers = entries.filter(
    (row) =>
      row.id !== entry.id &&
      row.id !== parent?.id &&
      row.parent !== entry.id &&
      cardKey(row) === cardKey(entry),
  );
  const elapsed =
    entry.started === null ? null : Math.max(0, (entry.finished ?? now) - entry.started);
  return (
    <div className="grid gap-4 text-[13px] wrap-anywhere sm:grid-cols-2">
      <section className="grid content-start gap-3">
        <h3 className="text-base font-semibold">{entry.title}</h3>
        <p className="flex flex-wrap items-center gap-2">
          <Role role={entry.role} /> · {entry.state} · {plural(entry.attempts, "attempt")}
        </p>
        {entry.state === "failed" && <Retry entry={entry} />}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 [&_dt]:text-muted-foreground">
          <dt>Card</dt>
          <dd>{entry.card}</dd>
          <dt>Revision</dt>
          <dd>{entry.revision}</dd>
          <dt>Item</dt>
          <dd>{entry.item}</dd>
          {elapsed !== null && (
            <>
              <dt>Elapsed</dt>
              <dd>{elapsed < 1000 ? `${elapsed} ms` : `${(elapsed / 1000).toFixed(1)} s`}</dd>
            </>
          )}
          {entry.model && (
            <>
              <dt>Model</dt>
              <dd>{entry.model}</dd>
            </>
          )}
        </dl>
        {entry.result && (
          <div>
            <h4 className="font-semibold">Proposal and result</h4>
            <p className="whitespace-pre-wrap">{entry.result}</p>
          </div>
        )}
        <p>
          {plural(entry.accepted, "accepted change")} · {entry.rejected.length} rejected
        </p>
        {!!entry.rejected.length && (
          <ul className="list-disc ps-4">
            {[...new Set(entry.rejected)].map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid content-start gap-4">
        <Sources entry={entry} captions={captions} showLine={showLine} />
        {parent && (
          <section>
            <h3 className="font-semibold">From</h3>
            <AssignmentLink entry={parent} select={select} />
          </section>
        )}
        {!!children.length && (
          <section>
            <h3 className="font-semibold">Produced work</h3>
            {children.map((row) => (
              <AssignmentLink key={row.id} entry={row} select={select} />
            ))}
          </section>
        )}
        {!!peers.length && (
          <section>
            <h3 className="font-semibold">Same card revision</h3>
            {peers.map((row) => (
              <AssignmentLink key={row.id} entry={row} select={select} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

export function AgentBoard({
  view,
  navigate,
  ...props
}: BoardProps & { view: BoardView; navigate: Navigate }) {
  const selected = props.entries.find((entry) => entry.id === view.selected);
  const select = (id: number) => navigate({ ...view, selected: id });
  if (selected) return <Detail key={selected.id} {...props} entry={selected} select={select} />;
  const entries = view.role
    ? props.entries.filter((entry) => entry.role === view.role)
    : props.entries;
  const cards = Map.groupBy(entries, cardKey);
  const discoveries = entries.filter(
    (entry) =>
      entry.accepted > 0 &&
      entry.role !== "topic" &&
      entry.role !== "connect" &&
      entry.role !== "wrap_up",
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {view.role && (
          <>
            <Role role={view.role} />
            <Button size="sm" variant="outline" onClick={() => navigate({})}>
              Show all roles
            </Button>
          </>
        )}
        {plural(cards.size, "card revision")} · {plural(entries.length, "assignment")}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {lanes.map((lane) => {
          const groups = [...cards].filter(([, rows]) => roles[rows[0].role][3] === lane);
          const results = lane === "Discoveries" ? discoveries : [];
          return (
            <section
              key={lane}
              className="grid min-w-0 content-start gap-2 rounded-xl bg-muted/60 p-2"
            >
              <h3 className="px-1 text-[13px] font-semibold">{lane}</h3>
              {!groups.length && !results.length && (
                <p className="px-1 text-xs text-muted-foreground">None yet</p>
              )}
              {groups.map(([key, rows]) => (
                <article key={key} className="rounded-lg border bg-card p-1 text-xs">
                  <h4 className="px-2 pt-2 font-semibold wrap-anywhere">
                    {rows[0].card.startsWith("turns:") ? "Recording turns" : rows[0].title}
                  </h4>
                  <p className="truncate px-2 py-1 text-muted-foreground">
                    Revision {rows[0].revision}
                  </p>
                  {rows.map((entry) => (
                    <Button
                      key={entry.id}
                      aria-label={`${roles[entry.role][0]}: ${entry.title}, ${entry.state}, revision ${entry.revision}, item ${entry.item}`}
                      variant="ghost"
                      size="auto"
                      className="w-full flex-wrap justify-between gap-1 px-2 py-2 text-xs"
                      onClick={() => select(entry.id)}
                    >
                      <Role role={entry.role} />
                      <span
                        className={cn(
                          "text-muted-foreground",
                          entry.state === "failed" && "text-destructive",
                        )}
                      >
                        {entry.state}
                      </span>
                      {entry.card.startsWith("turns:") && (
                        <span className="w-full truncate text-start font-normal">
                          {entry.title}
                        </span>
                      )}
                    </Button>
                  ))}
                </article>
              ))}
              {results.map((entry) => (
                <Button
                  key={entry.id}
                  size="auto"
                  variant="outline"
                  className="grid w-full justify-items-start gap-1 rounded-lg p-3 text-start text-xs whitespace-normal wrap-anywhere"
                  onClick={() => select(entry.id)}
                >
                  <Role role={entry.role} />
                  {entry.result || entry.title}
                  <span className="text-muted-foreground">
                    {plural(entry.accepted, "accepted change")}
                  </span>
                </Button>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
