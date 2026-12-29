import {
  captionKey,
  noteSessions,
  outcomeOf,
  type GraphEdge,
  type GraphNode,
  type GraphQuote,
  type IdeaSnapshot,
  type Poc,
  type PocIdea,
  type PocSuggestion,
} from "@app/contracts";
import {
  automaticIdea,
  includesPrivateText,
  makeDraft,
  privateDetails,
} from "@app/features/pocs/server/note-build";
import type { WorkshopDeps } from "@app/features/pocs/server/workshop";

export async function ideaGraph({ graph }: WorkshopDeps, occurrenceId: number) {
  const current = (await graph.listGraphs(occurrenceId)).find((g) => g.state === "current");
  if (!current)
    return { nodes: [] as GraphNode[], quotes: [] as GraphQuote[], edges: [] as GraphEdge[] };
  const [{ nodes, edges }, quotes] = await Promise.all([
    graph.getGraph(current.id),
    graph.quotes(current.id),
  ]);
  return { nodes, edges, quotes };
}

export async function noteSource(deps: WorkshopDeps, occurrenceId: number, noteId: string) {
  const note = await deps.notes.get(noteId);
  if (
    !note ||
    noteSessions(note).size !== 1 ||
    !noteSessions(note).has(occurrenceId) ||
    (await deps.transcripts.hasLegacyRestriction({ occurrenceId }))
  )
    return;
  const pin = automaticIdea(note, []);
  if (!pin) return;
  const draft = makeDraft(note, pin);
  if (includesPrivateText(pin.text, await privateDetails(draft, deps.transcripts))) return;
  return draft;
}

export const normalTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function changesSince(snapshot: IdeaSnapshot, previous?: IdeaSnapshot) {
  if (!previous) return [];
  const changes: string[] = [];
  if (snapshot.title !== previous.title) changes.push(`Title: ${snapshot.title}`);
  if (snapshot.notes !== previous.notes)
    changes.push(snapshot.notes ? `Your notes: ${snapshot.notes}` : "Notes removed");
  for (const field of ["requirements", "open", "conflicts"] as const) {
    for (const text of snapshot[field]) {
      if (!previous[field].includes(text))
        changes.push(
          `${field === "conflicts" ? "Conflict" : field === "open" ? "Open" : "Added"}: ${text}`,
        );
    }
    for (const text of previous[field]) {
      if (!snapshot[field].includes(text)) changes.push(`Removed: ${text}`);
    }
  }
  return changes;
}

export async function ideasFor(
  deps: WorkshopDeps,
  occurrenceId: number,
  prototypes: Poc[],
  pending: (id: number) => IdeaSnapshot | undefined,
  requested?: string,
): Promise<PocIdea[]> {
  const saved = await deps.pocs.suggestions(occurrenceId);
  const rows = new Map(saved.map((row) => [row.rootId, row]));
  const parents = new Map<string, string>();
  for (const poc of prototypes) {
    for (const rootId of poc.ideas) {
      parents.set(rootId, poc.ideas[0]);
      const row = rows.get(rootId);
      if (!row || row.verdict === "no")
        rows.set(rootId, {
          rootId,
          occurrenceId,
          why: poc.why,
          verdict: "possible",
          edit: row?.edit,
        });
    }
  }
  if (!rows.size && !requested) return [];
  const { nodes, edges, quotes } = await ideaGraph(deps, occurrenceId);
  const active = nodes.filter((n) => outcomeOf(n.status) !== "dropped");
  const byRoot = new Map(active.map((node) => [node.rootId, node]));
  if (
    requested &&
    byRoot.get(requested)?.type === "proposal" &&
    !rows.get(requested)?.edit?.dismissed
  ) {
    const row = rows.get(requested);
    if (!row || row.verdict === "no")
      rows.set(requested, {
        rootId: requested,
        occurrenceId,
        why: "From a meeting proposal",
        verdict: "possible",
      });
  }
  const groups = new Map<string, PocSuggestion[]>();
  for (const row of rows.values()) {
    if (
      row.verdict === "no" ||
      row.edit?.dismissed ||
      (!row.context?.note && !byRoot.has(row.rootId))
    )
      continue;
    let root = row.rootId;
    const seen = new Set<string>();
    while (!seen.has(root)) {
      seen.add(root);
      const parent = rows.get(root);
      const next = parents.get(root) ?? parent?.edit?.link ?? parent?.context?.parent;
      if (!next || next === root) break;
      root = next;
    }
    if (rows.get(root)?.edit?.dismissed) continue;
    const group = groups.get(root) ?? [];
    group.push(row);
    groups.set(root, group);
  }

  const cards: PocIdea[] = [];
  for (const [rootId, group] of groups) {
    const main = rows.get(rootId) ?? group[0];
    const note = main.context?.note;
    const draft = note && (await noteSource(deps, occurrenceId, note.noteId));
    if (note && (!draft || draft.pins[0].pinId !== note.pinId)) continue;
    const roots = [...new Set([rootId, ...group.map((s) => s.rootId)])];
    const ids = new Set<string>();
    const requirements = new Set<string>();
    const conflicts = new Set<string>();
    const open = new Set<string>();
    if (draft) requirements.add(draft.brief.does[0]);
    for (const row of group) {
      const node = byRoot.get(row.rootId);
      if (!node) continue;
      ids.add(node.id);
      const conflict = row.context?.conflict || outcomeOf(node.status) === "contested";
      (conflict ? conflicts : requirements).add(node.title);
      if (row.rootId !== rootId) {
        if (row.edit?.title) requirements.add(row.edit.title);
        if (row.edit?.notes) requirements.add(row.edit.notes);
      }
      for (const question of row.context?.open ?? []) open.add(question);
    }
    const adjacent = new Set(
      edges.flatMap((e) => (ids.has(e.srcId) ? [e.dstId] : ids.has(e.dstId) ? [e.srcId] : [])),
    );
    for (const node of active) {
      if (!adjacent.has(node.id)) continue;
      if (node.type === "constraint") requirements.add(node.title);
      else if (node.type === "question" && node.status === "open") open.add(node.title);
      else continue;
      ids.add(node.id);
    }
    const evidence = [
      ...new Map(
        quotes
          .filter((q) => ids.has(q.nodeId))
          .map((q) => [`${captionKey(q.sessionId, q.captionId)}:${q.quote}`, q]),
      ).values(),
    ];
    const snapshot: IdeaSnapshot = {
      title:
        main.edit?.title ??
        draft?.brief.title ??
        byRoot.get(rootId)?.title ??
        byRoot.get(group[0].rootId)!.title,
      notes: main.edit?.notes ?? "",
      requirements: [...requirements],
      conflicts: [...conflicts],
      open: [...open],
      evidence: evidence.map((q) => `${captionKey(q.sessionId, q.captionId)}:${Bun.hash(q.quote)}`),
    };
    const poc = prototypes.find((p) => p.ideas.includes(rootId));
    const version = poc?.versions.find((v) => v.state !== "failed");
    const previous = poc && (pending(poc.id) ?? version?.snapshot);
    const changes = changesSince(snapshot, previous);
    if (previous && !changes.length && snapshot.evidence.join() !== previous.evidence.join()) {
      const added = evidence.filter((_, i) => !previous.evidence.includes(snapshot.evidence[i]));
      if (added.length) changes.push(...added.map((q) => `New evidence: “${q.quote}”`));
      else changes.push("Source evidence changed");
    }
    if (
      !previous &&
      version &&
      (poc?.moved ||
        main.edit ||
        roots.some((id) => (byRoot.get(id)?.updatedAt ?? 0) > version.createdAt))
    ) {
      changes.push("The source idea changed since the previous build.");
    }
    cards.push({
      rootId,
      roots,
      note,
      snapshot,
      why: main.why,
      pocId: poc?.id,
      changes,
      revision: Bun.hash(JSON.stringify([roots, snapshot])).toString(),
      related: main.context?.related,
      quotes: evidence.map(({ speaker, quote, sessionId, captionId }) => ({
        speaker,
        quote,
        sessionId,
        captionId,
      })),
    });
  }
  return cards;
}

export function briefInput(snapshot: IdeaSnapshot) {
  return [
    snapshot.title,
    ...snapshot.requirements,
    ...(snapshot.notes ? [`User edits take priority: ${snapshot.notes}`] : []),
    ...snapshot.open.map((q) => `Unresolved, not a requirement: ${q}`),
    ...snapshot.conflicts.map(
      (c) => `Conflicting suggestion, do not silently replace a requirement: ${c}`,
    ),
  ].join("\n");
}
