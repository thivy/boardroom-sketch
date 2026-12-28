import {
  GraphRuleError,
  isNodeType,
  isStatusOf,
  type CommandResult,
  type GraphCommand,
  type GraphErrorCode,
  type GraphNode,
  type GraphStore,
  type NodeStatus,
  type PersonRef,
} from "@app/contracts";
import { json, readJson, rejectNonJson } from "@app/features/shared/server/http";

/** What a person can do to an item. Each is saved as theirs, and nothing the model does can overwrite it. */
export type GraphEdit =
  /** Puts it in ink: a decision is decided, an action is taken on, anything else is agreed to. */
  | { action: "ink"; nodeId: string; owner?: PersonRef }
  | {
      action: "correct";
      nodeId: string;
      title?: string;
      status?: string;
      /** An existing topic, a new one by name, or null for none. */
      topicId?: string | null;
      newTopic?: string;
      due?: string;
      owner?: PersonRef | null;
    }
  | { action: "remove"; nodeId: string }
  /** Takes back changes made here, newest first. */
  | { action: "undo"; opIds: number[] }
  | {
      action: "add";
      graphId: number;
      type: string;
      title: string;
      topicId?: string;
      /** The line it comes from. */
      line?: { sessionId: number; captionId: string; quote: string };
    };

export type GraphEditResult = {
  /** Hand these to `undo` to take the whole edit back. */
  opIds: number[];
  node: GraphNode | null;
};

const STATUS_OF: Record<GraphErrorCode, number> = {
  not_found: 404,
  invalid_input: 400,
  invalid_status: 400,
  invalid_transition: 409,
  precondition_failed: 409,
  invalid_edge: 400,
  invalid_role: 400,
  invalid_attrs: 400,
  missing_evidence: 400,
  missing_rationale: 400,
  unknown_caption: 404,
  unknown_person: 404,
  merge_mismatch: 409,
  outranked: 409,
};

const BY_HAND = { source: "human", rationale: "Changed by a person" } as const;
const MAX_TITLE = 200;

/** The status that means "agreed" for each type, given where the item is now. */
const INK: Partial<Record<GraphNode["type"], NodeStatus>> = {
  proposal: "adopted",
  decision: "confirmed",
  action: "committed",
  question: "answered",
  risk: "accepted",
  claim: "confirmed",
  constraint: "confirmed",
};

const ownersOf = (node: GraphNode) => node.people.filter((person) => person.role === "owner");

function inkCommands(node: GraphNode, owner?: PersonRef): GraphCommand[] {
  const nodeId = node.id;
  const commands: GraphCommand[] = [];
  if (owner && node.type === "action") {
    commands.push({
      kind: "link_person",
      input: { nodeId, person: owner, role: "owner", ...BY_HAND },
    });
  }
  const status = INK[node.type];
  // Something finished stays finished: inking it only adds the person's mark.
  if (status && node.status !== status && node.status !== "done") {
    commands.push({ kind: "set_status", input: { nodeId, status, ...BY_HAND } });
  }
  commands.push({ kind: "confirm_node", input: { nodeId, rationale: "Inked by a person" } });
  return commands;
}

function correctCommands(
  node: GraphNode,
  graphId: number,
  edit: Extract<GraphEdit, { action: "correct" }>,
): GraphCommand[] {
  const nodeId = node.id;
  const commands: GraphCommand[] = [];
  let topicId = edit.topicId;
  if (edit.newTopic?.trim()) {
    topicId = "$topic";
    commands.push({
      kind: "create_node",
      ref: "$topic",
      input: { graphId, type: "topic", title: edit.newTopic.trim(), evidence: [], ...BY_HAND },
    });
  }
  const changesNode = edit.title !== undefined || topicId !== undefined || edit.due !== undefined;
  if (changesNode) {
    commands.push({
      kind: "update_node",
      input: {
        nodeId,
        title: edit.title,
        topicId,
        attrs:
          edit.due === undefined || node.type !== "action"
            ? undefined
            : { dueText: edit.due.trim() || undefined, dueAt: undefined },
        ...BY_HAND,
      },
    });
  }

  const owners = ownersOf(node);
  const committed = node.type === "action" && node.status === "committed";
  if (edit.owner !== undefined) {
    if (edit.owner) {
      commands.push({
        kind: "link_person",
        input: { nodeId, person: edit.owner, role: "owner", ...BY_HAND },
      });
    } else if (committed && edit.status === undefined) {
      // Nobody has it any more, so it cannot still be taken on.
      commands.push({ kind: "set_status", input: { nodeId, status: "requested", ...BY_HAND } });
    }
  }
  if (edit.status !== undefined && edit.status !== node.status) {
    commands.push({
      kind: "set_status",
      input: { nodeId, status: edit.status as NodeStatus, ...BY_HAND },
    });
  }
  if (edit.owner !== undefined) {
    const keep = edit.owner && (edit.owner.speakerId || edit.owner.speaker);
    for (const person of owners) {
      if ((person.speakerId || person.speaker) === keep) continue;
      commands.push({
        kind: "unlink_person",
        input: { nodeId, person, role: "owner", ...BY_HAND },
      });
    }
  }
  return commands;
}

class EditError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Applies all of an edit or none of it: a refused step takes the ones before it back. */
async function applyAll(graph: GraphStore, commands: GraphCommand[]): Promise<CommandResult[]> {
  const results = await graph.apply(commands, { source: "human" });
  const refused = results.find((result) => !result.ok);
  if (!refused || refused.ok) return results;
  const done = results.flatMap((result) => (result.ok && result.nodeId ? [result.opId] : []));
  await graph.apply(done.reverse().map((opId) => ({ kind: "undo", input: { opId } })));
  throw new EditError(STATUS_OF[refused.code] ?? 409, refused.message, refused.code);
}

/** `POST GraphEdit`: a person's change to the graph. Answers with what is needed to undo it. */
export async function editGraph(request: Request, graph: GraphStore): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const edit = (await readJson<GraphEdit>(request)) as GraphEdit;
  try {
    return json(await run(edit, graph));
  } catch (error) {
    if (error instanceof EditError) {
      return json({ error: error.message, code: error.code }, error.status);
    }
    if (error instanceof GraphRuleError) {
      return json({ error: error.message, code: error.code }, STATUS_OF[error.code]);
    }
    throw error;
  }
}

async function run(edit: GraphEdit, graph: GraphStore): Promise<GraphEditResult> {
  if (edit.action === "undo") {
    if (!Array.isArray(edit.opIds) || !edit.opIds.every(Number.isInteger)) {
      throw new EditError(400, "Missing opIds");
    }
    const results = await graph.apply(
      edit.opIds.toReversed().map((opId) => ({ kind: "undo", input: { opId } })),
      { source: "human" },
    );
    const refused = results.find((result) => !result.ok);
    if (refused && !refused.ok) throw new EditError(409, refused.message, refused.code);
    const last = results.at(-1);
    return {
      opIds: [],
      node: (last?.ok && last.nodeId && (await graph.getNode(last.nodeId))) || null,
    };
  }

  if (edit.action === "add") {
    const title = edit.title?.trim();
    if (!Number.isInteger(edit.graphId) || !isNodeType(edit.type) || !title) {
      throw new EditError(400, "Missing graphId, type or title");
    }
    const [result] = await applyAll(graph, [
      {
        kind: "create_node",
        input: {
          graphId: edit.graphId,
          type: edit.type,
          title: title.slice(0, MAX_TITLE),
          topicId: edit.topicId,
          evidence: edit.line ? [edit.line] : [],
          ...BY_HAND,
          rationale: "Added by a person",
        },
      },
    ]);
    const nodeId = result.ok ? result.nodeId : undefined;
    return {
      opIds: result.ok ? [result.opId] : [],
      node: (nodeId && (await graph.getNode(nodeId))) || null,
    };
  }

  const node = await graph.getNode(edit.nodeId ?? "");
  if (!node) throw new EditError(404, "That item is gone");

  let commands: GraphCommand[];
  switch (edit.action) {
    case "ink":
      if (node.type === "action" && !edit.owner && ownersOf(node).length === 0) {
        throw new EditError(409, "Who is taking this on?", "needs_owner");
      }
      commands = inkCommands(node, edit.owner);
      break;
    case "correct":
      if (edit.title !== undefined && (!edit.title.trim() || edit.title.length > MAX_TITLE)) {
        throw new EditError(400, "An item needs a title");
      }
      if (edit.status !== undefined && !isStatusOf(node.type, edit.status)) {
        throw new EditError(400, `A ${node.type} has no status "${edit.status}"`);
      }
      if (
        edit.status === "committed" &&
        (edit.owner === null || (edit.owner === undefined && ownersOf(node).length === 0))
      ) {
        throw new EditError(409, "Who is taking this on?", "needs_owner");
      }
      commands = correctCommands(node, node.graphId, edit);
      break;
    case "remove":
      commands = [{ kind: "delete_node", input: { nodeId: node.id, ...BY_HAND } }];
      break;
    default:
      throw new EditError(400, "Unknown action");
  }
  const results = await applyAll(graph, commands);
  return {
    opIds: results.flatMap((result) => (result.ok ? [result.opId] : [])),
    node: (await graph.getNode(node.id)) ?? null,
  };
}
