import {
  INITIAL_STATUSES,
  STATUS_PRECONDITIONS,
  captionKey,
  isEdgeType,
  isNodeType,
  isPersonRole,
  isStatusOf,
  roleAllowed,
  type EvidenceInput,
  type GraphCommand,
  type GraphNode,
  type GraphQuote,
  type MeetingGraph,
  type NodeType,
  type PersonRef,
  type PersonRole,
  type RemovedNode,
  type StatusPrecondition,
} from "@app/contracts";
import type { LabelledLine, Labels } from "@app/agents";
import { quoteAppearsIn } from "./quotes";

/** Words that mark a decision as made, not floated. English only; extend as meetings show gaps. */
export const DECISION_MARKERS: readonly RegExp[] = [
  /\bdecision\b/i,
  /\b(?:we|i)(?:'ve| have)? decided\b/i,
  /\b(?:it|that)(?:'s| is) (?:decided|settled|agreed|final)\b/i,
  /\bwe(?:'re| are) (?:all )?(?:agreed|going (?:with|to go with))\b/i,
  /\b(?:let's|let us|we'll|we will) (?:all )?(?:go with|lock (?:it|that|this) in)\b/i,
  /\b(?:okay|ok|right|good|great|so|then),? (?:we're |that's )?agreed\b/i,
  /\bthat's the plan\b/i,
  /\blet's do (?:it|that)\b/i,
];

export const hasDecisionMarker = (line: string) =>
  DECISION_MARKERS.some((pattern) => pattern.test(line));

export type Rejection = {
  /** The change's position in the answer. */
  index: number;
  op: string;
  reason: string;
  change: unknown;
};

export type Plan = {
  commands: GraphCommand[];
  /** For each command, which change in the answer it came from. */
  origins: number[];
  rejections: Rejection[];
  /** Changes kept but made weaker, for example a decision with no marker left tentative. */
  adjustments: string[];
};

export type PlanOptions = {
  graph: MeetingGraph;
  labels: Labels;
  removed?: readonly RemovedNode[];
  /** The quotes behind items that are already there, for a topic made from them. */
  quotes?: readonly GraphQuote[];
  /** A step that looks across the conversation works its links out, so they are its own conclusions. */
  infersLinks?: boolean;
};

type Raw = Record<string, unknown>;
type Checked = { evidence: EvidenceInput[]; lines: LabelledLine[]; dropped: number };

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const REF = /^\$[A-Za-z0-9_]+$/;

const wordsOf = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
const sameTitle = (a: string, b: string) => wordsOf(a).join(" ") === wordsOf(b).join(" ");
const alike = (a: string, b: string) => {
  const [first, second] = [new Set(wordsOf(a)), new Set(wordsOf(b))];
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared / Math.max(1, Math.min(first.size, second.size)) >= 0.5;
};

/** Topics exist before what sits under them, and people and links before the statuses that need them. */
const STEP: Record<string, number> = { add_node: 1, link_person: 2, add_edge: 3 };
const stepOf = (change: Raw) =>
  change?.op === "add_node" && change.nodeType === "topic" ? 0 : (STEP[str(change?.op)] ?? 4);

const SAME_SUBJECT = "It is about the same subject";

const isRaw = (value: unknown): value is Raw => typeof value === "object" && value !== null;

/**
 * Checks what the model proposed and turns it into commands for the graph. Nothing here trusts the
 * model: quotes are matched against the transcript, ids against what was shown, and statuses are
 * held to what the words support. A change that fails a check is dropped and reported, not repaired.
 */
export function planChanges(
  value: unknown,
  { graph, labels, removed = [], quotes = [], infersLinks = false }: PlanOptions,
): Plan {
  const plan: Plan = { commands: [], origins: [], rejections: [], adjustments: [] };
  const { graphId } = graph;
  const answer = (value as { changes?: unknown } | null)?.changes;
  if (!Array.isArray(answer)) {
    const reason = "The answer has no list of changes";
    plan.rejections.push({ index: -1, op: "", reason, change: value });
    return plan;
  }
  const changes = answer.map((item) => (isRaw(item) ? item : {}));

  const reject = (index: number, reason: string) =>
    void plan.rejections.push({
      index,
      op: str(changes[index].op),
      reason,
      change: changes[index],
    });

  /** The quotes that really appear on the lines they name. */
  function verify(change: Raw): Checked {
    const checked: Checked = { evidence: [], lines: [], dropped: 0 };
    for (const item of Array.isArray(change.evidence) ? (change.evidence as Raw[]) : []) {
      const line = labels.lines.get(str(item?.line));
      const quote = str(item?.quote);
      if (line && quote && quoteAppearsIn(quote, line.text)) {
        checked.evidence.push({ sessionId: line.sessionId, captionId: line.captionId, quote });
        checked.lines.push(line);
      } else {
        checked.dropped++;
      }
    }
    return checked;
  }

  // ---- the nodes an answer can name ----

  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const quotesOf = Map.groupBy(quotes, (quote) => quote.nodeId);
  /** Names this answer gave to nodes: new ones, and ones that turned out to exist already. */
  const defined = new Map<string, { id: string; type: NodeType }>();
  const topicNames = new Map<string, string>();
  const owned = new Set<string>();
  const roles = new Set<string>();

  function find(label: string): { id: string; type: NodeType; node?: GraphNode } | undefined {
    const known = defined.get(label);
    if (known) return { ...known, node: byId.get(known.id) };
    const node = byId.get(labels.aliases.resolve(label) ?? "");
    return node && { id: node.id, type: node.type, node };
  }

  /** A topic by alias, by ref, or by its words. One named for the first time is made from the item's own quotes. */
  function topicFor(
    label: string,
    evidence: readonly EvidenceInput[],
    push: (command: GraphCommand) => void,
  ): string | undefined {
    if (!label) return undefined;
    const known = find(label);
    if (known) return known.type === "topic" ? known.id : undefined;
    if (/^(?:\$|n\d+$)/.test(label) || evidence.length === 0) return undefined;
    const existing = graph.nodes.find(
      (node) => node.type === "topic" && sameTitle(node.title, label),
    );
    if (existing) return existing.id;
    const named = [...defined.values()].find(
      (item) => item.type === "topic" && sameTitle(topicNames.get(item.id) ?? "", label),
    );
    if (named) return named.id;
    const ref = `$topic_${topicNames.size + 1}`;
    defined.set(ref, { id: ref, type: "topic" });
    topicNames.set(ref, label);
    push({
      kind: "create_node",
      ref,
      input: {
        graphId,
        type: "topic",
        title: label,
        evidence: evidence.map(({ sessionId, captionId, quote }) => ({
          sessionId,
          captionId,
          quote,
        })),
        source: "stated",
      },
    });
    return ref;
  }

  // A link to a node this answer creates is folded into that node's creation, so a committed
  // action has its owner from the start.
  const created = new Set(
    changes.filter((change) => change.op === "add_node").map((change) => str(change.ref)),
  );
  const folded = new Map<string, { person: PersonRef; role: PersonRole; change: Raw }[]>();
  const foldedAt = new Set<number>();
  changes.forEach((change, index) => {
    if (change.op !== "link_person" || !created.has(str(change.target))) return;
    const person = labels.people.get(str(change.person));
    if (!person || !isPersonRole(change.role)) return;
    const target = str(change.target);
    folded.set(target, [...(folded.get(target) ?? []), { person, role: change.role, change }]);
    foldedAt.add(index);
  });

  const order = changes
    .map((_, index) => index)
    .sort((a, b) => stepOf(changes[a]) - stepOf(changes[b]) || a - b);

  for (const index of order) {
    const change = changes[index];
    if (foldedAt.has(index)) continue;
    const checked = verify(change);
    const { evidence } = checked;
    const quoted = () => {
      if (evidence.length > 0) return true;
      reject(index, checked.dropped > 0 ? "No quote was found on the line it names" : "No quote");
      return false;
    };
    const push = (command: GraphCommand) => {
      plan.commands.push(command);
      plan.origins.push(index);
    };
    const because = str(change.because) || undefined;

    switch (str(change.op)) {
      case "add_node": {
        const ref = str(change.ref);
        const type = change.nodeType;
        const title = str(change.title);
        if (!REF.test(ref) || defined.has(ref)) {
          reject(index, "ref must be a new name such as $a");
          break;
        }
        if (!isNodeType(type)) {
          reject(index, "Unknown node type");
          break;
        }
        if (!title) {
          reject(index, "No title");
          break;
        }

        const offered = folded.get(ref) ?? [];
        const links = offered.filter((link) => roleAllowed(link.role, type));
        const lines = [...checked.lines];
        for (const link of offered) {
          const more = verify(link.change);
          evidence.push(...more.evidence);
          lines.push(...more.lines);
        }
        if (!quoted()) break;

        const twin = graph.nodes.find((node) => node.type === type && sameTitle(node.title, title));
        if (twin) {
          defined.set(ref, { id: twin.id, type });
          push({ kind: "add_evidence", input: { nodeId: twin.id, evidence, source: "stated" } });
          plan.adjustments.push(`${title}: already there, so its quotes were added to it`);
          break;
        }
        const from = new Set(lines.map((line) => captionKey(line.sessionId, line.captionId)));
        const gone = removed.find(
          (item) =>
            item.type === type &&
            alike(item.title, title) &&
            (item.lines.length === 0 || item.lines.some((line) => from.has(line))),
        );
        if (gone) {
          reject(index, "A person removed this");
          break;
        }

        let status = str(change.status) || undefined;
        const initial = INITIAL_STATUSES[type] as readonly string[];
        // Raised and already settled in the same breath: it starts as usual and then moves.
        const then = status && !initial.includes(status) ? status : undefined;
        if (then) status = undefined;
        const due = str(change.due);
        const hasOwner = links.some((link) => link.role === "owner");
        if (type === "decision" && status === "decided" && !isMade(lines)) {
          plan.adjustments.push(`${title}: no explicit decision marker, left tentative`);
          status = "tentative";
        }
        if (type === "action") {
          const wanted = status ?? (hasOwner || due ? "requested" : "intent");
          if (wanted === "committed" && !hasOwner) {
            status = due ? "requested" : "intent";
            plan.adjustments.push(`${title}: no owner, so ${status} rather than committed`);
          } else if (wanted === "requested" && !hasOwner && !due) {
            status = "intent";
            plan.adjustments.push(`${title}: no owner and no date, so intent`);
          } else {
            status = wanted;
          }
        }

        const topicId = type === "topic" ? undefined : topicFor(str(change.topic), evidence, push);
        if (type === "topic") topicNames.set(ref, title);
        else if (str(change.topic) && !topicId) {
          plan.adjustments.push(`${title}: unknown topic ${str(change.topic)}, left ungrouped`);
        }

        defined.set(ref, { id: ref, type });
        if (hasOwner) owned.add(ref);
        for (const link of links) roles.add(`${ref}:${link.role}`);
        push({
          kind: "create_node",
          ref,
          input: {
            graphId,
            type,
            title,
            status: status as never,
            topicId,
            confidence: typeof change.confidence === "number" ? change.confidence : undefined,
            attrs: (type === "action" && due ? { dueText: due } : undefined) as never,
            people: links.map(({ person, role }) => ({ person, role })),
            evidence,
            source: "stated",
          },
        });
        if (then) moveTo({ id: ref, type }, then, { ...checked, evidence, lines }, push);
        break;
      }

      case "add_edge": {
        const type = change.edgeType;
        const from = find(str(change.from));
        const to = find(str(change.to));
        if (type === "about") {
          // An item sits under its topic; a second link saying so would only be noise.
          if (from && to?.type === "topic" && from.type !== "topic") {
            push({
              kind: "update_node",
              input: { nodeId: from.id, topicId: to.id, rationale: SAME_SUBJECT, source: "stated" },
            });
          }
          break;
        }
        if (!isEdgeType(type)) reject(index, "Unknown edge type");
        else if (type === "contradicts" && !infersLinks) {
          reject(index, "contradicts is inferred; it is left to the Connect step");
        } else if (!from || !to) reject(index, "from or to is not a node that was shown");
        else if (infersLinks && !because) reject(index, "A link needs a reason");
        else if (quoted()) {
          roles.add(`${to.id}:${type}`);
          push({
            kind: "add_edge",
            input: {
              type,
              srcId: from.id,
              dstId: to.id,
              confidence: typeof change.confidence === "number" ? change.confidence : undefined,
              evidence,
              ...(infersLinks ? { source: "inferred", rationale: because } : { source: "stated" }),
            },
          });
        }
        break;
      }

      case "set_status": {
        const target = find(str(change.target));
        let status = str(change.status);
        if (!target) {
          reject(index, "target is not a node that was shown");
          break;
        }
        // "Confirmed" is what a person does afterwards; in the meeting itself it is a decision.
        if (target.node?.status === "tentative" && status === "confirmed") status = "decided";
        if (!isStatusOf(target.type, status)) {
          reject(index, `A ${target.type} has no status "${status}"`);
          break;
        }
        if (target.node?.status === status) break;
        if (!quoted()) break;
        const refusal = moveTo(target, status, checked, push, because);
        if (refusal) reject(index, refusal);
        break;
      }

      case "update_node": {
        const target = find(str(change.target));
        const title = str(change.title);
        const due = str(change.due);
        const topicId =
          target && target.type !== "topic"
            ? topicFor(str(change.topic), evidence, push)
            : undefined;
        if (!target) reject(index, "target is not a node that was shown");
        else if (!title && !due && !topicId) reject(index, "Nothing to change");
        else if (quoted()) {
          push({
            kind: "update_node",
            input: {
              nodeId: target.id,
              title: title || undefined,
              attrs: due && target.type === "action" ? { dueText: due } : undefined,
              topicId,
              evidence,
              source: "stated",
            },
          });
        }
        break;
      }

      case "set_topic": {
        const target = find(str(change.target));
        const own = target ? (quotesOf.get(target.id) ?? []) : [];
        const topicId = target && topicFor(str(change.topic), own, push);
        if (!target || !topicId || target.type === "topic") {
          reject(index, "target or topic is not a node that was shown");
        } else if (target.node?.topicId !== topicId) {
          push({
            kind: "update_node",
            input: {
              nodeId: target.id,
              topicId,
              rationale: SAME_SUBJECT,
              source: "stated",
            },
          });
        }
        break;
      }

      case "merge": {
        const keep = find(str(change.keep));
        const drop = find(str(change.drop));
        if (!keep || !drop || keep.id === drop.id) reject(index, "Not two nodes that were shown");
        else if (keep.type !== drop.type) reject(index, "Only items of one type can be merged");
        else {
          push({
            kind: "merge_nodes",
            input: {
              survivorId: keep.id,
              loserId: drop.id,
              rationale: because ?? "They say the same thing",
              source: "stated",
            },
          });
        }
        break;
      }

      case "link_person": {
        const target = find(str(change.target));
        const person = labels.people.get(str(change.person));
        if (!target) reject(index, "target is not a node that was shown");
        else if (!person) reject(index, "person is not someone in these turns");
        else if (!isPersonRole(change.role) || !roleAllowed(change.role, target.type)) {
          reject(index, "That role does not fit that item");
        } else if (quoted()) {
          if (change.role === "owner") owned.add(target.id);
          roles.add(`${target.id}:${change.role}`);
          push({
            kind: "link_person",
            input: { nodeId: target.id, person, role: change.role, evidence, source: "stated" },
          });
        }
        break;
      }

      case "add_evidence": {
        const target = find(str(change.target));
        if (!target) reject(index, "target is not a node that was shown");
        else if (quoted()) {
          push({ kind: "add_evidence", input: { nodeId: target.id, evidence, source: "stated" } });
        }
        break;
      }

      default:
        reject(index, `Unknown op "${str(change.op)}"`);
    }
  }

  /**
   * Moves a node to a status the words support, or says why not. Some statuses only restate a link; when
   * the model gave the status without the link, the person who said the words is the one it is about.
   */
  function moveTo(
    target: { id: string; type: NodeType; node?: GraphNode },
    status: string,
    { evidence, lines }: Checked,
    push: (command: GraphCommand) => void,
    because?: string,
  ): string | undefined {
    if (!isStatusOf(target.type, status)) return `A ${target.type} has no status "${status}"`;
    const making = status === "decided" || status === "confirmed";
    if (target.type === "decision" && making && !isMade(lines)) {
      return "No explicit decision marker, so the decision stays tentative";
    }
    const needed = neededRole(target.type, status);
    if (needed && !hasLink(target, needed)) {
      const { speaker } = lines[0];
      push({
        kind: "link_person",
        input: {
          nodeId: target.id,
          person: speaker,
          role: needed.role,
          evidence,
          source: "stated",
        },
      });
    }
    push({
      kind: "set_status",
      input: { nodeId: target.id, status, evidence, rationale: because, source: "stated" },
    });
    return undefined;
  }

  /** The role that lets a node take on a status, and the edges that would do instead. */
  function neededRole(type: NodeType, status: string) {
    const rules = STATUS_PRECONDITIONS[type] as Record<string, StatusPrecondition> | undefined;
    const rule = rules?.[status];
    if (rule?.kind === "owner") return { role: "owner" as PersonRole, edges: [] };
    if (rule?.kind === "edge" && rule.orRole) return { role: rule.orRole, edges: rule.types };
    return undefined;
  }

  function hasLink(
    target: { id: string; node?: GraphNode },
    { role, edges }: { role: PersonRole; edges: readonly string[] },
  ) {
    return (
      (role === "owner" && owned.has(target.id)) ||
      roles.has(`${target.id}:${role}`) ||
      edges.some((type) => roles.has(`${target.id}:${type}`)) ||
      target.node?.people.some((person) => person.role === role) === true ||
      graph.edges.some((edge) => edge.dstId === target.id && edges.includes(edge.type))
    );
  }

  return plan;
}

/** A decision is made when somebody says so, or when two people say the same thing. */
function isMade(lines: readonly LabelledLine[]): boolean {
  const voices = new Set(lines.map(({ speaker }) => speaker.speakerId || speaker.speaker));
  return voices.size >= 2 || lines.some((line) => hasDecisionMarker(line.text));
}
