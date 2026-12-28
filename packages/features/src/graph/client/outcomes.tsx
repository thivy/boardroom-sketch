import { isInInk, isInPencil, outcomeOf, type GraphNode, type NodeType } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { MotionCount } from "@app/ui/components/motion";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  ListChecksIcon,
  UserIcon,
  XIcon,
} from "@app/ui/components/icons";
import { useRef, type ReactElement, type ReactNode, type RefObject } from "react";
import { createStore } from "@app/features/shared/client/create-store";
import { friendlyDay, shortDay } from "@app/features/shared/client/format";
import { LinkButton } from "@app/features/shared/client/link-button";
import { Scratch } from "@app/features/shared/client/sketch/scribble";
import { TYPE_ICONS } from "@app/features/shared/client/flow/icons";
import type { FlowType } from "@app/features/shared/flow/flow-model";
import { canInk, Inkable } from "@app/features/graph/client/press-to-ink";
import { useEdit, type SeriesView } from "@app/features/graph/client/use-graph";

const NUMBERS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];
const spelled = (count: number) => NUMBERS[count] ?? String(count);

const ownerOf = (node: GraphNode) => node.people.find((person) => person.role === "owner");
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

type Speakers = readonly { key: string; name: string }[];

/** The one sentence that says what most needs finishing. */
function unfinished(nodes: readonly GraphNode[]) {
  const orphan = nodes.find((node) => node.type === "action" && !ownerOf(node));
  if (orphan) return `Nobody has taken this on: ${lower(orphan.title)}.`;
  const contested = nodes.find((node) => outcomeOf(node.status) === "contested");
  if (contested) return `People still disagree about this: ${lower(contested.title)}.`;
  const leaning = nodes.find((node) => node.type === "decision");
  if (leaning) return `Almost decided: ${lower(leaning.title)}.`;
  const question = nodes.find((node) => node.type === "question");
  return question ? `Nobody answered: ${lower(question.title)}` : "";
}

const WHY: Partial<Record<NodeType, string>> = {
  action: "Needs an owner",
  decision: "Pending decision",
  question: "Unanswered",
};

const reason = (node: GraphNode) =>
  outcomeOf(node.status) === "contested" ? "Contested" : (WHY[node.type] ?? "Still open");

/**
 * What a meeting has not finished. It slides in when people start to wrap up, while there is still time
 * to do something about it, and can be opened whenever somebody wants it.
 */
export function StillInPencil({
  occurrenceId,
  nodes,
  speakers,
  series,
  wrappingUp,
  onSelect,
  onClose,
  openMeeting,
}: {
  occurrenceId: number;
  nodes: readonly GraphNode[];
  speakers: Speakers;
  series: SeriesView | undefined;
  /** It opened by itself, because somebody sounded as if they were leaving. */
  wrappingUp: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
}) {
  const open = nodes.filter(isInPencil);
  const before = series?.leftOpen;
  return (
    <section aria-label="Open items" className="grid grid-cols-[minmax(0,1fr)] gap-5 p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="grid gap-1.5">
          {wrappingUp && <p className="text-[13px] text-muted-foreground">Before you go</p>}
          <h2 className="text-xl font-semibold tracking-tight text-balance">
            {open.length === 0
              ? "No open items"
              : `${spelled(open.length)} open ${open.length === 1 ? "item" : "items"}`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {open.length === 0 ? "Everything that came up has somewhere to go." : unfinished(open)}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </header>

      <ul className="grid gap-1">
        {open.map((node) => {
          const Icon = TYPE_ICONS[node.type as FlowType];
          return (
            <li key={node.id}>
              <Inkable
                node={node}
                occurrenceId={occurrenceId}
                speakers={speakers}
                onSelect={onSelect}
                className="text-[15px] leading-snug font-medium"
                detail={
                  <>
                    <Icon aria-hidden="true" className="size-3.5" />
                    {reason(node)}
                    {outcomeOf(node.status) === "contested" && <Scratch />}
                  </>
                }
                extra={<Answered node={node} occurrenceId={occurrenceId} />}
              />
            </li>
          );
        })}
      </ul>

      {before && before.items.length > 0 && (
        <div className="grid gap-3 rounded-panel bg-card p-4">
          <h3 className="text-[13px] font-semibold">Left open on {shortDay(before.startedAt)}</h3>
          <ul className="grid gap-1.5">
            {before.items.slice(0, 8).map((item) => (
              <li key={item.rootId} className="text-sm text-muted-foreground">
                {item.title}
              </li>
            ))}
          </ul>
          <LinkButton size="sm" className="w-fit" link={openMeeting(before.occurrenceId)}>
            Open that meeting
          </LinkButton>
        </div>
      )}
    </section>
  );
}

function OutcomeHeading({
  title,
  target,
}: {
  title: string;
  target: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <h3 ref={target} tabIndex={-1} className="scroll-mt-5 text-lg font-semibold tracking-tight">
      {title}
    </h3>
  );
}

/** A question is finished by an answer, not by ink. */
function Answered({ node, occurrenceId }: { node: GraphNode; occurrenceId: number }) {
  const edit = useEdit(occurrenceId);
  if (node.type !== "question") return null;
  return (
    <button
      type="button"
      disabled={edit.isPending}
      onClick={() => edit.mutate({ action: "correct", nodeId: node.id, status: "answered" })}
      className="rounded-full bg-secondary px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-control-hover hover:text-ink"
    >
      It was answered
    </button>
  );
}

const titleClass = (node: GraphNode) =>
  isInInk(node)
    ? "text-[15px] leading-relaxed font-medium text-ink"
    : "text-[15px] leading-relaxed";

/** What it came to: what was decided, who is doing what, and what is still open. Every line opens its words. */
export function Outcomes({
  occurrenceId,
  nodes,
  speakers,
  onSelect,
  beside,
}: {
  occurrenceId: number;
  nodes: readonly GraphNode[];
  speakers: Speakers;
  onSelect: (id: string) => void;
  /** Prototypes built from the meeting. */
  beside?: ReactNode;
}) {
  const decisions = useRef<HTMLHeadingElement>(null);
  const assignments = useRef<HTMLHeadingElement>(null);
  const unresolved = useRef<HTMLHeadingElement>(null);
  // An idea somebody pressed to ink is as decided as a decision.
  const decided = nodes.filter((node) => node.type !== "action" && isInInk(node));
  const taken = nodes.flatMap((node) => {
    if (node.type !== "action" || outcomeOf(node.status) === "dropped") return [];
    const owner = ownerOf(node);
    return owner ? [{ node, owner }] : [];
  });
  const open = nodes.filter(
    (node) => isInPencil(node) && !(node.type === "action" && ownerOf(node)),
  );
  const hasAgreements = decided.length > 0 || taken.length > 0;
  const groups = Map.groupBy(open, reason);
  const metrics = [
    {
      label: "Decisions",
      count: decided.length,
      icon: TYPE_ICONS.decision,
      tone: "text-ok",
      target: decisions,
    },
    {
      label: "Assigned actions",
      count: taken.length,
      icon: ListChecksIcon,
      tone: "text-(color:--pencil-4)",
      target: assignments,
    },
    {
      label: "Still open",
      count: open.length,
      icon: CircleDashedIcon,
      tone: "text-amber",
      target: unresolved,
    },
  ];
  const shared = { occurrenceId, speakers, onSelect };

  if (nodes.every((node) => node.type === "topic" || node.type === "entity")) return null;
  return (
    <section aria-label="What it came to" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8">
      <nav aria-label="Brief overview" className="-mx-2 grid grid-cols-3 gap-2">
        {metrics.map(({ label, count, icon: Icon, tone, target }) => (
          <Button
            variant="ghost"
            size="auto"
            key={label}
            aria-label={`${count} ${label}`}
            disabled={!count}
            className="group/stat grid min-w-0 content-start justify-start justify-items-start gap-1 rounded-xl p-2 text-start whitespace-normal disabled:hover:bg-transparent"
            onClick={() => {
              target.current?.focus({ preventScroll: true });
              target.current?.scrollIntoView({ block: "start" });
            }}
          >
            <span className="flex items-center gap-2.5 text-2xl font-medium tracking-tight tabular-nums @lg/meeting:text-3xl">
              <Icon aria-hidden="true" className={`size-5 ${tone}`} />
              <MotionCount value={count} />
              {count > 0 && (
                <ArrowDownIcon
                  aria-hidden="true"
                  className="hidden size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover/stat:opacity-100 group-focus-visible/stat:opacity-100 @lg/meeting:block"
                />
              )}
            </span>
            <span className="text-xs font-medium text-muted-foreground @lg/meeting:text-[13px]">
              {label}
            </span>
          </Button>
        ))}
      </nav>
      {!hasAgreements && !open.length && (
        <p className="text-sm text-muted-foreground">Nothing confirmed yet.</p>
      )}
      <div className="grid min-w-0 max-w-[76ch] grid-cols-1 gap-8 empty:hidden">
        {decided.length > 0 && (
          <section className="grid gap-3">
            <OutcomeHeading title="Decisions" target={decisions} />
            <ul className="grid gap-1.5">
              {decided.map((node) => (
                <li key={node.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                  <CheckCircle2Icon aria-hidden="true" className="mt-2.5 size-4 text-ok" />
                  <Inkable {...shared} node={node} className={titleClass(node)} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {taken.length > 0 && (
          <section className="grid gap-3">
            <OutcomeHeading title="Assigned actions" target={assignments} />
            <ul className="grid gap-2">
              {taken.map(({ node, owner }) => {
                const due =
                  node.attrs.dueText || (node.attrs.dueAt != null && friendlyDay(node.attrs.dueAt));
                return (
                  <li key={node.id}>
                    <Inkable
                      {...shared}
                      node={node}
                      className={titleClass(node)}
                      detail={
                        <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 wrap-anywhere">
                          <span className="inline-flex items-center gap-1.5">
                            <UserIcon className="size-3.5 shrink-0" />
                            {owner.speaker || "Unknown speaker"}
                          </span>
                          {due && (
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarDaysIcon className="size-3.5 shrink-0" />
                              {due}
                            </span>
                          )}
                        </span>
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {open.length > 0 && (
          <section className="grid min-w-0 gap-5">
            <OutcomeHeading title="Still open" target={unresolved} />
            {Array.from(groups, ([why, items]) => (
              <div key={why} className="grid min-w-0 gap-1.5">
                <h4 className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className={
                      outcomeOf(items[0].status) === "contested"
                        ? "size-1.5 rounded-full bg-red-pencil"
                        : "size-1.5 rounded-full bg-amber"
                    }
                  />
                  {why} <span className="tabular-nums">{items.length}</span>
                </h4>
                <ul className="grid gap-1">
                  {items.map((node) => (
                    <li key={node.id}>
                      <Inkable {...shared} node={node} className={titleClass(node)} />
                      {node.type === "question" && (
                        <Answered node={node} occurrenceId={occurrenceId} />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
      </div>
      {nodes.some(canInk) && (
        <p className="text-xs text-muted-foreground">
          Select an item to see its source. Hold a decision or action to confirm it.
        </p>
      )}
      {beside}
    </section>
  );
}

const matters = createStore({ skipped: false });

/** The only question a page of thoughts asks when it is finished. The answer is inked. */
export function WhatMattersMost({
  occurrenceId,
  nodes,
}: {
  occurrenceId: number;
  nodes: readonly GraphNode[];
}) {
  const skipped = matters.useStore((state) => state.skipped);
  const edit = useEdit(occurrenceId);
  const ideas = nodes.filter(
    (node) =>
      (node.type === "proposal" || node.type === "decision") && outcomeOf(node.status) === "open",
  );
  const chosen =
    nodes.some((node) => node.origin === "human" && isInInk(node)) ||
    nodes.some((node) => node.type === "proposal" && outcomeOf(node.status) === "agreed");
  if (skipped || chosen || ideas.length < 2) return null;
  return (
    <section
      aria-label="Which of these matters most?"
      className="grid animate-rise gap-4 rounded-panel bg-well p-5"
    >
      <h2 className="text-xl font-semibold tracking-tight">Which of these matters most?</h2>
      <ul className="flex flex-wrap gap-2.5">
        {ideas.slice(0, 9).map((node) => (
          <li key={node.id}>
            <button
              type="button"
              disabled={edit.isPending}
              onClick={() => edit.mutate({ action: "ink", nodeId: node.id })}
              className="group flex items-center gap-2 rounded-control bg-card px-4 py-2.5 text-start text-sm font-medium transition-colors hover:bg-control-hover"
            >
              {node.title}
              <ArrowRightIcon className="size-4 opacity-0 group-hover:opacity-100" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => matters.set({ skipped: true })}
        className="w-fit text-[13px] text-muted-foreground hover:underline"
      >
        None of them yet
      </button>
    </section>
  );
}
