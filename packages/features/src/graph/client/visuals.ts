import {
  outcomeOf,
  type EdgeFamily,
  type EdgeType,
  type NodeType,
  type Outcome,
} from "@app/contracts";
import { BoxIcon, HashIcon, type LucideIcon } from "lucide-react";
import { TYPE_ICONS } from "../../shared/client/flow/icons";

export const NODE_VISUALS: Record<NodeType, { label: string; icon: LucideIcon }> = {
  topic: { label: "Topic", icon: HashIcon },
  proposal: { label: "Proposal", icon: TYPE_ICONS.proposal },
  decision: { label: "Decision", icon: TYPE_ICONS.decision },
  action: { label: "Action", icon: TYPE_ICONS.action },
  question: { label: "Question", icon: TYPE_ICONS.question },
  risk: { label: "Risk", icon: TYPE_ICONS.risk },
  claim: { label: "Claim", icon: TYPE_ICONS.claim },
  constraint: { label: "Constraint", icon: TYPE_ICONS.constraint },
  entity: { label: "Mentioned", icon: BoxIcon },
};

export const FAMILY_VISUALS: Record<EdgeFamily, { label: string; color: string; dash?: string }> = {
  build: { label: "Builds on", color: "var(--ink)" },
  oppose: { label: "Opposes", color: "var(--red)" },
  revise: { label: "Revises", color: "var(--amber)" },
  plan: { label: "Depends on", color: "var(--pencil-4)" },
  struct: { label: "Organises", color: "var(--graphite)", dash: "2 4" },
};

export const OUTCOME_COLORS: Record<Outcome, string> = {
  agreed: "var(--ink)",
  open: "var(--graphite)",
  contested: "var(--red)",
  dropped: "var(--muted)",
};

/** A topic is where things sit, so it is drawn plainly whatever its status. */
export const outcomeOfNode = (node: { type: NodeType; status: string }): Outcome =>
  node.type === "topic" || node.type === "entity" ? "open" : outcomeOf(node.status);

export const humanize = (value: string) => value.replaceAll("_", " ");

/** The node's drawn radius: topics are hubs, and a node grows a little with the edges it has. */
export const nodeRadius = (type: NodeType, degree: number) =>
  type === "topic" ? 20 + Math.min(degree, 8) : 11 + Math.min(degree * 1.2, 7);

export const edgeLabel = (type: EdgeType) => humanize(type);
