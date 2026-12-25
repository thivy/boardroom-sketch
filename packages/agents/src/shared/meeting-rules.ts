import {
  EDGE_RULES,
  EDGE_TYPES,
  INITIAL_STATUSES,
  NODE_TRANSITIONS,
  NODE_TYPES,
  PERSON_ROLES,
  PERSON_ROLE_NAMES,
} from "@app/contracts";

/** The vocabulary as the prompt states it, written from the same constants the store enforces. */
export function vocabulary(): string {
  const statuses = NODE_TYPES.map((type) => {
    const moves = Object.entries(NODE_TRANSITIONS[type] as Record<string, readonly string[]>)
      .filter(([, to]) => to.length > 0)
      .map(([from, to]) => `${from} to ${to.join(" or ")}`)
      .join("; ");
    return `- ${type}: starts as ${INITIAL_STATUSES[type].join(" or ")}${moves && `. Moves: ${moves}`}`;
  });
  const edges = EDGE_TYPES.filter((type) => type !== "about").map((type) => {
    const rule = EDGE_RULES[type];
    return `- ${type}${rule.symmetric ? " (two-way)" : ""}: ${rule.from.join("|")} to ${rule.to.join("|")}`;
  });
  const roles = PERSON_ROLE_NAMES.map(
    (role) => `- ${role}: ${role === "mentioned" ? "any node" : PERSON_ROLES[role].join("|")}`,
  );
  return [
    "Node types and statuses:",
    ...statuses,
    "",
    "Edge types:",
    ...edges,
    "",
    "Roles a person can have on a node:",
    ...roles,
  ].join("\n");
}

export const TOPIC_RULES = `Topics are what the conversation is about, in two to four plain words: "Launch date", "Vendor contract", "Hiring".
- Give every item a topic. Look at the topics already there first and reuse one whenever the item belongs to that subject, even when the words differ ("ship it on the ninth" belongs to "Launch date").
- In "topic" give the alias of a listed topic, or a ref you defined, or the words of a new topic.
- Create a topic only when nothing listed fits. Keep topics few and broad: a whole meeting has about three to seven. Never make one that holds a single detail, and never two for one subject.`;

export const STATUS_RULES = `Statuses move as people react. Report the move on the item that was already there; do not make a second item for the reaction.
- The group settles something: add a decision for it, even when it settles a proposal that is already there, and set_status that proposal to adopted. "Agreed" from others is evidence for the same decision.
- A decision is changed: set_status the old decision to reversed and add the new decision.
- Somebody objects to or doubts a proposal, decision or claim: set_status challenged (contested for a claim), quoting the objection, and link_person challenged_by for who objected.
- Somebody answers a question: set_status answered, and link_person answered_by for who answered.
- Somebody says they will do an action ("I'll take that", "leave it with me"): link_person owner for them, then set_status committed. Being asked is only requested.
- An idea is turned down or its owner gives it up: rejected or withdrawn. A task is no longer needed: dropped.`;
