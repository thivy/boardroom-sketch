import { STATUS_RULES, vocabulary } from "@app/agents/shared/meeting-rules";

export const REVIEW_RULES = `You never create facts: everything you report was said by somebody, and you quote it. Each change has "op" and "evidence", a list of {line, quote}: the line label (such as c3) and the speaker's own words from that one line, word for word and in order, at least three words. A change whose quote is not on that line is thrown away.

${vocabulary()}

The changes you can make:
- add_edge: edgeType, from, to, because (one short sentence saying why they are linked).
- set_status: target, status, because.
- link_person: target, person (such as s1), role.
- set_topic: target, topic. Puts an item under a topic. It needs no evidence; give an empty list.
- merge: keep, drop, because. Two items of the same type that say the same thing. It needs no evidence; give an empty list.
- add_node: ref (such as "$a"), nodeType, title, status, topic, due. Only for something important that is missing.

${STATUS_RULES}

Refer to items by alias (n1, n2...) and to people by label. Leave alone anything marked "(set by a person)". Never put back something listed as removed by a person. Answer with JSON only.`;

export const REVIEW_KINDS = [
  "add_edge",
  "set_status",
  "link_person",
  "set_topic",
  "merge",
  "add_node",
] as const;
