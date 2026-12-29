import type { Agents } from "@app/agents";
import type {
  AgentBoard,
  Assignment,
  BoardInput,
  BoardRole,
  GraphStore,
  NodeType,
  PipelineLog,
  Turn,
} from "@app/contracts";
import { planChanges } from "@app/features/graph/server/plan";
import { holdToRules, parseVerdict, type Verdict } from "@app/features/graph/server/triage";

type Specialist = "action" | "decision" | "question" | "risk" | "idea";
const signals: Partial<Record<Verdict["expects"][number], Specialist>> = {
  commitment: "action",
  intention: "action",
  decision: "decision",
  question: "question",
  answer: "question",
  risk: "risk",
  fact: "idea",
};

export type BoardAgents = Pick<Agents, "triage" | "extract" | "connect" | "wrapUp">;
export type Work = {
  turns: Turn[];
  before: Turn[];
  touches: string[];
  topic?: string;
  specialists?: Specialist[];
  candidate?: {
    title: string;
    evidence: { sessionId: number; captionId: string; quote: string }[];
  };
  saved?: boolean;
};
export type BoardStores = { board: AgentBoard; graph: GraphStore; log: PipelineLog };

const subscriptions: Partial<Record<BoardRole, NodeType[]>> = {
  action: ["action"],
  decision: ["decision"],
  question: ["question"],
  risk: ["risk", "constraint"],
  idea: ["proposal", "claim", "entity"],
};

function topicJobs(job: Assignment, work: Work, topic: string, title: string): BoardInput[] {
  if (!work.specialists?.length) return [child(job, "extract", work)];
  const next = { ...work, candidate: undefined, topic, touches: [...work.touches, topic] };
  return work.specialists.map((role) => ({
    ...child(job, role, next, title),
    card: topic,
    revision: job.item,
  }));
}

export function child(job: Assignment, role: BoardRole, work: Work, title = job.title): BoardInput {
  const { graphId, occurrenceId, sessionId, account, card, revision, item, evidence } = job;
  return {
    graphId,
    occurrenceId,
    sessionId,
    account,
    card,
    revision,
    item,
    evidence,
    title,
    role,
    parent: job.id,
    payload: JSON.stringify(work),
  };
}

const normal = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export async function perform(
  { board, graph, log }: BoardStores,
  job: Assignment,
  agents: BoardAgents,
  signal: AbortSignal,
  check: () => Promise<boolean>,
) {
  const { graphId, occurrenceId, role } = job;
  const work: Work = JSON.parse(job.payload);
  const { turns, before, touches, candidate } = work;
  const turnIds = turns.map((t) => t.id);
  const current = await graph.getGraph(graphId);
  const quotes = await graph.quotes(graphId);
  const removed = await graph.removedByPeople(graphId);
  const input = { turns, graph: current, quotes, removed, touches, before };

  if (role === "triage") {
    const answer = await agents.triage(
      { turn: turns[0], earlier: before, graph: current, quotes },
      signal,
      job.attempts === 1,
    );
    const { verdict, overridden } = holdToRules(
      parseVerdict(answer.value, answer.context.aliases),
      before.at(-1),
    );
    if (!(await check())) return;
    const latest = await graph.getGraph(graphId);
    board.complete(job, { result: verdict.route, model: answer.model, rejected: [] }, [], () => {
      if (verdict.route === "skip") return [];
      const next = { ...work, touches: verdict.touches };
      const general = () => [child(job, "extract", next)];
      const roles = new Set<Specialist>();
      for (const signal of verdict.expects) {
        const specialist = signals[signal];
        if (!specialist) return general();
        roles.add(specialist);
      }
      if (!roles.size || roles.size > 2 || verdict.touches.length !== answer.value.touches.length)
        return general();
      const focused = { ...next, specialists: [...roles] };
      if (!verdict.touches.length) return [child(job, "theme", focused)];
      // Only reuse a topic when every named thread still resolves to that same topic.
      const topics = new Set(
        verdict.touches.map((id) => latest.nodes.find((n) => n.id === id)?.topicId),
      );
      const topic = latest.nodes.find((n) => n.type === "topic" && topics.has(n.id));
      return topics.size === 1 && topic
        ? topicJobs(job, focused, topic.id, topic.title)
        : general();
    });
    await log.record(occurrenceId, "triage", {
      graphId,
      turnId: turnIds[0],
      speaker: turns[0].speaker,
      ...verdict,
      overridden,
      modelRoute: answer.value.route,
      model: answer.model,
      modelUse: answer.modelUse,
      ms: answer.durationMs,
    });
    return verdict.wakeConnect;
  }

  if (role === "topic" && candidate) {
    if (!(await check())) return;
    const latest = await graph.getGraph(graphId);
    const twin = latest.nodes.find(
      (n) => n.type === "topic" && normal(n.title) === normal(candidate.title),
    );
    if (
      !twin &&
      (await graph.removedByPeople(graphId)).some(
        (n) => n.type === "topic" && normal(n.title) === normal(candidate.title),
      )
    ) {
      board.supersede(job);
      return;
    }
    board.complete(
      job,
      { result: twin ? `Reused ${twin.title}` : candidate.title, rejected: [] },
      twin
        ? [{ kind: "add_evidence", input: { nodeId: twin.id, evidence: candidate.evidence } }]
        : [{ kind: "create_node", input: { graphId, type: "topic", ...candidate } }],
      ([result]) => {
        if (!result.ok) return [];
        const topic = twin?.id ?? result.nodeId;
        if (!topic) throw new Error("Missing topic after reconciliation");
        return topicJobs(job, work, topic, twin?.title ?? candidate.title);
      },
    );
    return;
  }

  const topic = current.nodes.find((n) => n.id === work.topic);
  if (work.topic && !topic) {
    board.supersede(job);
    return;
  }
  const types = subscriptions[role];
  const focus =
    role === "theme" ? { types: ["topic"] } : types ? { types, topic: topic?.title } : undefined;
  const review = role === "connect" || role === "wrap_up";
  const final = role === "wrap_up" ? await agents.wrapUp(input, signal) : undefined;
  const answer =
    final ??
    (role === "connect"
      ? await agents.connect(input, signal)
      : await agents.extract({ ...input, focus }, signal));
  if (!(await check())) return;
  const latestRemoved = await graph.removedByPeople(graphId);
  const latestQuotes = await graph.quotes(graphId);
  const latest = await graph.getGraph(graphId);
  if (
    topic &&
    !latest.nodes.some(
      (n) => n.id === topic.id && n.title === topic.title && n.status === topic.status,
    )
  ) {
    board.supersede(job);
    const next = latest.nodes.find((n) => n.id === topic.id);
    if (next)
      board.enqueue([
        { ...child(job, role, work, next.title), revision: `${job.item}:${next.updatedAt}` },
      ]);
    return;
  }
  const { labels } = answer.context;
  const rejected: string[] = [];
  const refs = new Set<string>();
  for (const change of answer.value.changes) {
    if (change.op === "add_node" && types?.includes(change.nodeType)) refs.add(change.ref);
  }
  const changes = answer.value.changes.flatMap((change) => {
    if ("target" in change && change.op !== "add_evidence") {
      const target = labels.aliases.resolve(change.target);
      const original = current.nodes.find((n) => n.id === target);
      const now = latest.nodes.find((n) => n.id === target);
      if (
        original &&
        (!now || now.updatedAt !== original.updatedAt || now.origin !== original.origin)
      ) {
        rejected.push(`Item changed while ${role} was reading it: ${original.title}`);
        return [];
      }
    }
    if (role === "theme" && change.op === "add_node" && change.nodeType === "topic")
      return [change];
    if (!focus) return [change];
    if (types && topic) {
      if (change.op === "add_node" && types.includes(change.nodeType))
        return [{ ...change, topic: labels.aliases.of(topic.id) }];
      if ("target" in change) {
        const node = current.nodes.find((n) => n.id === labels.aliases.resolve(change.target));
        if (
          refs.has(change.target) ||
          (node && types.includes(node.type) && (!node.topicId || node.topicId === topic.id))
        ) {
          return [
            change.op === "update_node"
              ? { ...change, topic: labels.aliases.of(topic.id) }
              : change,
          ];
        }
      }
      if (change.op === "add_edge" && refs.has(change.from)) return [change];
    }
    rejected.push(`Outside ${role} assignment: ${change.op}`);
    return [];
  });
  const plan = planChanges(changes, {
    graph: latest,
    labels,
    removed: latestRemoved,
    quotes: latestQuotes,
    infersLinks: review,
  });
  rejected.push(...plan.rejections.map((r) => r.reason));
  const children: BoardInput[] = [];
  if (role === "theme") {
    for (const command of plan.commands) {
      const title =
        command.kind === "create_node"
          ? command.input.title
          : command.kind === "add_evidence"
            ? latest.nodes.find((n) => n.id === command.input.nodeId)?.title
            : undefined;
      if (!title || !("evidence" in command.input) || !command.input.evidence) continue;
      const candidate = { title, evidence: command.input.evidence };
      children.push({
        ...child(job, "topic", { ...work, candidate }, title),
        card: `theme:${normal(title)}`,
      });
    }
    if (children.length !== 1) children.splice(0, children.length, child(job, "extract", work));
  }
  const titles = plan.commands.flatMap((c) => (c.kind === "create_node" ? [c.input.title] : []));
  const incomplete =
    final && board.list(graphId).some((j) => j.state === "failed" && j.role !== "triage");
  const result =
    role === "theme"
      ? children
          .filter((c) => c.role === "topic")
          .map((c) => c.title)
          .join("; ") || "No single theme; reading turn directly"
      : incomplete
        ? "Incomplete coverage: some assignments failed."
        : titles.join("; ") || (plan.commands.length ? "Reviewed existing items" : "No changes");
  const results = board.complete(
    job,
    { model: answer.model, result, rejected, summary: final?.value.summary.trim() },
    role === "theme" ? [] : plan.commands,
    () => children,
  );
  if (!results) return;
  for (const rejection of plan.rejections)
    await log.record(occurrenceId, "rejection", { graphId, turnIds, ...rejection });
  for (const [index, entry] of results.entries()) {
    if (!entry.ok)
      await log.record(occurrenceId, "rejection", {
        graphId,
        turnIds,
        index: plan.origins[index],
        op: plan.commands[index].kind,
        reason: entry.message,
        change: plan.commands[index],
      });
  }
  const accepted = results.filter((r) => r.ok).length;
  await log.record(occurrenceId, review ? role : "extract", {
    graphId,
    turnIds,
    role,
    model: answer.model,
    modelUse: answer.modelUse,
    promptChars: answer.promptChars,
    ms: answer.durationMs,
    accepted,
    proposed: answer.value.changes.length,
    rejected: rejected.length + results.length - accepted,
    adjustments: plan.adjustments,
  });
}
