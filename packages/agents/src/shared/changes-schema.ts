import { EDGE_TYPES, NODE_TYPES, PERSON_ROLE_NAMES } from "@app/contracts";
import { z } from "zod";

const text = z.string();
const optionalText = text.nullable().default(null);
const confidence = z.number().nullable().default(null);
const evidence = z.array(z.object({ line: text, quote: text }));

const changes = {
  add_node: z.object({
    op: z.enum(["add_node"]),
    ref: text,
    nodeType: z.enum(NODE_TYPES),
    title: text,
    status: optionalText,
    topic: optionalText,
    due: optionalText,
    confidence,
    evidence,
  }),
  add_edge: z.object({
    op: z.enum(["add_edge"]),
    edgeType: z.enum(EDGE_TYPES),
    from: text,
    to: text,
    confidence,
    because: optionalText,
    evidence,
  }),
  set_status: z.object({
    op: z.enum(["set_status"]),
    target: text,
    status: text,
    because: optionalText,
    evidence,
  }),
  update_node: z.object({
    op: z.enum(["update_node"]),
    target: text,
    title: optionalText,
    due: optionalText,
    topic: optionalText,
    evidence,
  }),
  link_person: z.object({
    op: z.enum(["link_person"]),
    target: text,
    person: text,
    role: z.enum(PERSON_ROLE_NAMES),
    evidence,
  }),
  add_evidence: z.object({ op: z.enum(["add_evidence"]), target: text, evidence }),
  set_topic: z.object({ op: z.enum(["set_topic"]), target: text, topic: text, evidence }),
  merge: z.object({ op: z.enum(["merge"]), keep: text, drop: text, because: text, evidence }),
};

export function changesSchema<Kind extends keyof typeof changes>(kinds: readonly Kind[]) {
  return z.object({ changes: z.array(z.union(kinds.map((kind) => changes[kind]))) });
}
