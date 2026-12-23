import {
  headlineOf,
  isInInk,
  isInPencil,
  outcomeOf,
  type GraphNode,
  type MeetingSummary,
  type NodeType,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { ArrowRightIcon, XIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { createStore } from "../../shared/client/create-store";
import { shortDay } from "../../shared/client/format";
import { LinkButton } from "../../shared/client/link-button";
import { Scratch } from "../../shared/client/sketch/scribble";
import { TYPE_ICONS } from "../../shared/client/flow/icons";
import type { FlowType } from "../../shared/flow/flow-model";
import { canInk, Inkable } from "./press-to-ink";
import { useEdit, type SeriesView } from "./use-graph";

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
  action: "Needs somebody to take it on",
  decision: "Not quite decided",
  question: "Not answered",
};

const reason = (node: GraphNode) =>
  outcomeOf(node.status) === "contested" ? "People disagree" : (WHY[node.type] ?? "Still open");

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
    <section
      aria-label="Still in pencil"
      className="grid animate-slide-in grid-cols-[minmax(0,1fr)] gap-5 p-5"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="grid gap-1.5">
          {wrappingUp && <p className="text-[13px] text-muted-foreground">Before you go</p>}
          <h2 className="font-pencil text-[32px] leading-[1.02] text-balance">
            {open.length === 0
              ? "Nothing is left in pencil"
              : `${spelled(open.length)} ${open.length === 1 ? "thing is" : "things are"} still in pencil`}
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
                className="font-pencil text-[23px] leading-[1.08]"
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
        <div data-private="" className="grid gap-2 border-t pt-4">
          <h3 className="text-[13px] font-semibold">Left open on {shortDay(before.startedAt)}</h3>
          <ul className="grid gap-1.5">
            {before.items.slice(0, 8).map((item) => (
              <li
                key={item.rootId}
                className="font-pencil text-[20px] leading-tight text-foreground/75"
              >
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

function OutcomeList({
  title,
  empty,
  children,
}: {
  title: string;
  empty?: string;
  children: ReactNode[];
}) {
  if (children.length === 0 && !empty) return null;
  return (
    <section className="grid content-start gap-2.5">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {children.length > 0 ? (
        <ul className="grid gap-1">{children}</ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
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
      className="rounded-full border bg-popover px-3 py-1 text-[12.5px] font-medium text-muted-foreground hover:border-ink hover:text-ink"
    >
      It was answered
    </button>
  );
}

const titleClass = (node: GraphNode) =>
  isInInk(node)
    ? "font-ink text-[18px] leading-snug font-medium text-ink"
    : "font-pencil text-[22px] leading-[1.1]";

/** What it came to: what was decided, who is doing what, and what is still open. Every line opens its words. */
export function Outcomes({
  occurrenceId,
  nodes,
  summary,
  speakers,
  onSelect,
  beside,
}: {
  occurrenceId: number;
  nodes: readonly GraphNode[];
  summary: MeetingSummary | null;
  speakers: Speakers;
  onSelect: (id: string) => void;
  /** Prototypes built from the meeting. */
  beside?: ReactNode;
}) {
  const of = (type: NodeType) => nodes.filter((node) => node.type === type);
  // An idea somebody pressed to ink is as decided as a decision.
  const decided = nodes.filter((node) => node.type !== "action" && isInInk(node));
  const actions = of("action").filter((node) => outcomeOf(node.status) !== "dropped");
  const taken = actions.filter((node) => ownerOf(node));
  const open = nodes.filter(
    (node) => isInPencil(node) && !(node.type === "action" && ownerOf(node)),
  );
  const { ink } = headlineOf(nodes);
  const questions = of("question").filter((node) => outcomeOf(node.status) === "open").length;

  const shared = { occurrenceId, speakers, onSelect };

  if (nodes.every((node) => node.type === "topic" || node.type === "entity")) return null;
  return (
    <section aria-label="What it came to" className="grid gap-6 border-t bg-card/60 px-7 py-6">
      {(ink === 0 || summary) && (
        <p className="font-ink max-w-4xl text-[21px] leading-[1.4] text-pretty">
          {ink === 0
            ? `Nothing in ink yet${questions > 0 ? `, ${questions} open ${questions === 1 ? "question" : "questions"}` : ""}. That is useful to know too. `
            : ""}
          {summary?.text}
        </p>
      )}
      {nodes.some(canInk) && (
        <p className="text-[13px] text-muted-foreground">
          Hold a decision or an action to ink it. It gets your mark, and nothing the app does can
          change it after that.
        </p>
      )}
      <div className="grid gap-8 [grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))]">
        <OutcomeList title="Decided" empty="Nothing was decided.">
          {decided.map((node) => (
            <li key={node.id}>
              <Inkable {...shared} node={node} className={titleClass(node)} />
            </li>
          ))}
        </OutcomeList>
        <OutcomeList title="Who is doing what" empty="Nobody took anything on.">
          {taken.map((node) => (
            <li key={node.id}>
              <Inkable
                {...shared}
                node={node}
                className={titleClass(node)}
                detail={[
                  ownerOf(node)?.speaker,
                  node.type === "action" ? node.attrs.dueText : undefined,
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
            </li>
          ))}
        </OutcomeList>
        <OutcomeList title="Still open">
          {open.map((node) => (
            <li key={node.id}>
              <Inkable
                {...shared}
                node={node}
                className={titleClass(node)}
                detail={reason(node)}
                extra={<Answered node={node} occurrenceId={occurrenceId} />}
              />
            </li>
          ))}
        </OutcomeList>
        {beside}
      </div>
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
      className="grid animate-rise gap-4 border-t bg-card/60 px-7 py-6"
    >
      <h2 className="font-pencil text-[32px] leading-none">Which of these matters most?</h2>
      <ul className="flex flex-wrap gap-2.5">
        {ideas.slice(0, 9).map((node) => (
          <li key={node.id}>
            <button
              type="button"
              disabled={edit.isPending}
              onClick={() => edit.mutate({ action: "ink", nodeId: node.id })}
              className="font-pencil group flex items-center gap-2 rounded-full border border-dashed border-graphite/60 px-4 py-1.5 text-[21px] leading-tight hover:border-ink hover:border-solid hover:text-ink"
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
