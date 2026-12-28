import {
  NODE_STATUSES,
  captionKey,
  outcomeOf,
  speakerKey,
  type GraphNode,
  type GraphOp,
  type GraphQuote,
  type MeetingGraph,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import { Field, FieldLabel } from "@app/ui/components/field";
import { Input } from "@app/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { Textarea } from "@app/ui/components/textarea";
import { cn, vars } from "@app/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { PencilIcon, Trash2Icon, XIcon } from "@app/ui/components/icons";
import type { ReactNode } from "react";
import { request } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";
import { clockTime } from "@app/features/shared/client/format";
import { goToLine } from "@app/features/shared/client/meeting-focus";
import { pencilVar } from "@app/features/shared/client/theme";
import { OUTCOME_LABELS } from "@app/features/shared/flow/flow-model";
import { coloursOf } from "@app/features/shared/flow/palette";
import { PressToInk } from "@app/features/graph/client/press-to-ink";
import { useEdit } from "@app/features/graph/client/use-graph";
import {
  FAMILY_VISUALS,
  NODE_VISUALS,
  edgeLabel,
  humanize,
} from "@app/features/graph/client/visuals";

const panel = createStore({ editing: false, showingHistory: false, namingTopic: false });

/** A ref for the form: another item's form starts without the field for a new topic. */
const forgetTopicName = () => () => panel.set({ namingTopic: false });

const NEW_TOPIC = "+new";
const UNSORTED = "+unsorted";
const NOBODY = "+nobody";

/** What each kind of item can be, in words a person would use. */
const statusLabel = (status: string) =>
  ({
    intent: "Nobody has it yet",
    requested: "Asked for",
    committed: "Taken on",
    orphaned: "Lost its owner",
    tentative: "Leaning this way",
    decided: "Decided",
    confirmed: "Confirmed",
  })[status] ?? humanize(status).replace(/^./, (letter) => letter.toUpperCase());

function Choice({
  name,
  label,
  items,
  defaultValue,
  onValueChange,
}: {
  name: string;
  label: string;
  items: { value: string; label: string }[];
  defaultValue: string;
  onValueChange?: (value: string | null) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select name={name} items={items} defaultValue={defaultValue} onValueChange={onValueChange}>
        <SelectTrigger />
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function EditForm({
  node,
  graph,
  occurrenceId,
  speakers,
}: {
  node: GraphNode;
  graph: MeetingGraph;
  occurrenceId: number;
  speakers: readonly { key: string; name: string }[];
}) {
  const edit = useEdit(occurrenceId);
  const topics = graph.nodes.filter((item) => item.type === "topic");
  const owner = node.people.find((person) => person.role === "owner");
  const ownerKey = owner ? owner.speakerId || `name:${owner.speaker}` : NOBODY;
  const topicValue = node.topicId ?? UNSORTED;
  const namingTopic = panel.useStore((state) => state.namingTopic);

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const title = text("title");
    const topic = text("topic");
    const newTopic = text("newTopic");
    const status = text("status");
    const nextOwner = text("owner");
    const due = text("due");
    const person = speakers.find((speaker) => speaker.key === nextOwner);
    edit.mutate(
      {
        action: "correct",
        nodeId: node.id,
        ...(title !== node.title && { title }),
        ...(status !== node.status && { status }),
        ...(topic === NEW_TOPIC
          ? newTopic && { newTopic }
          : topic && topic !== topicValue && { topicId: topic === UNSORTED ? null : topic }),
        ...(node.type === "action" && {
          ...(due !== (node.attrs.dueText ?? "") && { due }),
          ...(nextOwner !== ownerKey && {
            owner: person
              ? {
                  speakerId: person.key.startsWith("name:") ? "" : person.key,
                  speaker: person.name,
                }
              : null,
          }),
        }),
      },
      { onSuccess: () => panel.set({ editing: false }) },
    );
  }

  return (
    <form
      ref={forgetTopicName}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit(event.currentTarget);
      }}
    >
      <Field name="title">
        <FieldLabel>What it says</FieldLabel>
        <Textarea defaultValue={node.title} rows={2} maxLength={200} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Choice
          name="status"
          label="Where it landed"
          defaultValue={node.status}
          items={NODE_STATUSES[node.type].map((status) => ({
            value: status,
            label: statusLabel(status),
          }))}
        />
        {node.type !== "topic" && (
          <Choice
            name="topic"
            label="Topic"
            defaultValue={topicValue}
            items={[
              { value: UNSORTED, label: "Unsorted" },
              ...topics.map((topic) => ({ value: topic.id, label: topic.title })),
              { value: NEW_TOPIC, label: "New topic…" },
            ]}
            onValueChange={(topic) => panel.set({ namingTopic: topic === NEW_TOPIC })}
          />
        )}
        {node.type === "action" && (
          <>
            <Choice
              name="owner"
              label="Who has it"
              defaultValue={ownerKey}
              items={[
                { value: NOBODY, label: "Nobody yet" },
                ...speakers.map((speaker) => ({
                  value: speaker.key,
                  label: speaker.name || "Unknown speaker",
                })),
              ]}
            />
            <Field name="due">
              <FieldLabel>Due</FieldLabel>
              <Input defaultValue={node.attrs.dueText ?? ""} placeholder="by Friday" />
            </Field>
          </>
        )}
      </div>
      {namingTopic && (
        <Field name="newTopic">
          <FieldLabel>Name of the new topic</FieldLabel>
          <Input maxLength={80} />
        </Field>
      )}
      {edit.isError && (
        <p role="alert" className="text-[13px] text-red-pencil">
          {edit.error.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={edit.isPending}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={() => panel.set({ editing: false })}>
          Cancel
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Your correction stays, even if the meeting is read again.
      </p>
    </form>
  );
}

function describe(op: GraphOp): string {
  switch (op.kind) {
    case "create_node":
      return op.detail.carried
        ? "Kept from an earlier version"
        : `Noted as ${humanize(op.detail.status)}`;
    case "set_status":
      return `${statusLabel(op.detail.from)} → ${statusLabel(op.detail.to)}`;
    case "update_node":
      return `Changed ${Object.keys(op.detail.changed)
        .map(
          (name) =>
            ({ topicId: "its topic", attrs: "its details", title: "its words" })[name] ?? name,
        )
        .join(" and ")}`;
    case "merge_nodes":
      return `Joined with “${op.detail.title}”`;
    case "link_person":
      return `${op.detail.person.speaker}: ${humanize(op.detail.person.role)}`;
    case "unlink_person":
      return `${op.detail.person.speaker} is no longer ${humanize(op.detail.person.role)}`;
    case "add_evidence":
      return "Said again";
    case "delete_node":
      return "Removed";
    case "confirm_node":
      return "Inked by hand";
    case "restore_node":
      return "Undone";
    case "add_edge":
      return `Linked: ${edgeLabel(op.detail.type)}`;
    case "delete_edge":
      return `Unlinked: ${edgeLabel(op.detail.type)}`;
  }
}

function History({ node }: { node: GraphNode }) {
  const history = useQuery({
    queryKey: ["graph-history", node.id, node.updatedAt],
    queryFn: () => request<GraphOp[]>(`/api/graph/history?node=${encodeURIComponent(node.id)}`),
  });
  return (
    <ol className="grid gap-3 rounded-control bg-well p-3 text-[13px]">
      {history.data?.map((op) => (
        <li key={op.id}>
          <span className="flex justify-between gap-3">
            <span>
              {describe(op)}
              {op.source === "human" && <span className="text-muted-foreground"> by a person</span>}
              {op.source === "inferred" && (
                <span className="text-muted-foreground"> worked out by the app</span>
              )}
            </span>
            <time className="text-muted-foreground tabular-nums">{clockTime(op.createdAt)}</time>
          </span>
          {op.rationale && op.source !== "human" && (
            <span className="block text-muted-foreground">{op.rationale}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

export type ItemPanelProps = {
  node: GraphNode;
  graph: MeetingGraph;
  quotes: readonly GraphQuote[];
  occurrenceId: number;
  speakers: readonly { key: string; name: string }[];
  onSelect: (id: string) => void;
  onClose: () => void;
  /** What another feature offers for this item, such as building a prototype of it. */
  extra?: ReactNode;
};

/** One item and the words behind it. "Why did we decide that?" is answered by the first thing in it. */
export function ItemPanel({
  node,
  graph,
  quotes,
  occurrenceId,
  speakers,
  onSelect,
  onClose,
  extra,
}: ItemPanelProps) {
  const editing = panel.useStore((state) => state.editing);
  const showingHistory = panel.useStore((state) => state.showingHistory);
  const edit = useEdit(occurrenceId);
  const { icon: Icon, label } = NODE_VISUALS[node.type];
  const outcome = outcomeOf(node.status);
  const topic = graph.nodes.find((item) => item.id === node.topicId);
  const own = quotes.filter((quote) => quote.nodeId === node.id);
  const byId = new Map(graph.nodes.map((item) => [item.id, item]));
  const links = graph.edges
    .filter((edge) => edge.srcId === node.id || edge.dstId === node.id)
    .map((edge) => {
      const outgoing = edge.srcId === node.id;
      return { edge, outgoing, other: byId.get(outgoing ? edge.dstId : edge.srcId) };
    })
    .filter((link) => link.other && link.edge.type !== "about");
  const colours = coloursOf(speakers);
  const colourOf = (quote: GraphQuote) => colours.get(speakerKey(quote)) ?? -1;

  return (
    <section
      aria-label={node.title}
      className="grid animate-slide-in grid-cols-[minmax(0,1fr)] gap-5 p-5"
    >
      <header className="grid gap-3 pb-1">
        <div className="flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
          <span className="flex items-center gap-2">
            <Icon aria-hidden="true" className="size-4" />
            {label}
            {topic && <> in {topic.title}</>}
          </span>
          <span className="flex">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Correct it"
              onClick={() => panel.set({ editing: !editing })}
            >
              <PencilIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Remove it"
              disabled={edit.isPending}
              onClick={() =>
                edit.mutate({ action: "remove", nodeId: node.id }, { onSuccess: onClose })
              }
            >
              <Trash2Icon />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
              <XIcon />
            </Button>
          </span>
        </div>
        <h2
          className={cn(
            "text-balance",
            "text-lg leading-snug tracking-tight",
            outcome === "agreed" ? "font-semibold text-ink" : "font-medium",
            outcome === "contested" && "text-red-pencil",
            outcome === "dropped" && "text-muted-foreground line-through decoration-1",
          )}
        >
          {node.title}
        </h2>
        {node.type !== "topic" && (
          <p className="text-[13px]">
            <b className="font-semibold">{OUTCOME_LABELS[outcome]}</b>
            <span className="text-muted-foreground">
              {" "}
              · {statusLabel(node.status)}
              {node.origin === "human" && " · set by hand"}
            </span>
          </p>
        )}
        {node.people.length > 0 && (
          <p className="text-[13px] text-muted-foreground">
            {node.people
              .map((person) => `${person.speaker || "Someone"} (${humanize(person.role)})`)
              .join(", ")}
          </p>
        )}
      </header>

      {editing ? (
        <EditForm
          key={node.id}
          node={node}
          graph={graph}
          occurrenceId={occurrenceId}
          speakers={speakers}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          <PressToInk node={node} occurrenceId={occurrenceId} speakers={speakers} />
          {extra}
        </div>
      )}

      <div className="grid gap-3">
        <h3 className="section-label">Transcript evidence</h3>
        {own.length === 0 && (
          <p className="text-[13px] text-muted-foreground">Added by hand, so nobody said it.</p>
        )}
        {own.map((quote) => (
          <button
            key={`${quote.sessionId}:${quote.captionId}`}
            type="button"
            title="Show it in the transcript"
            onClick={() => goToLine(captionKey(quote.sessionId, quote.captionId))}
            className="grid gap-2 rounded-xl bg-card p-4 text-left transition-colors hover:bg-secondary"
            style={vars({ "--speaker": pencilVar(colourOf(quote)) })}
          >
            <span className="text-sm leading-relaxed">“{quote.quote}”</span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--speaker)" />
              {quote.speaker || "Unknown speaker"} at {clockTime(quote.saidAt)}
            </span>
          </button>
        ))}
      </div>

      {links.length > 0 && (
        <div className="grid gap-1.5">
          <h3 className="section-label">Connections</h3>
          {links.map(({ edge, outgoing, other }) => (
            <button
              key={edge.id}
              type="button"
              title={edge.rationale ?? undefined}
              onClick={() => onSelect(other!.id)}
              className="grid rounded-xl px-2 py-1.5 text-left text-[13px] hover:bg-secondary"
            >
              <span
                className="text-(color:--edge)"
                style={vars({ "--edge": FAMILY_VISUALS[edge.family].color })}
              >
                {outgoing ? `This ${edgeLabel(edge.type)}` : `${edgeLabel(edge.type)} this`}
              </span>
              <span>{other!.title}</span>
            </button>
          ))}
        </div>
      )}

      <Collapsible
        open={showingHistory}
        onOpenChange={(open) => panel.set({ showingHistory: open })}
      >
        <CollapsibleTrigger className="text-[13px] font-semibold">
          How it got here
        </CollapsibleTrigger>
        <CollapsiblePanel className="pt-2">
          <History node={node} />
        </CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
