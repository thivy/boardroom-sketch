import { EXPECTS } from "@app/agents/triage/schema";

const signals: Record<(typeof EXPECTS)[number], string> = {
  decision:
    "announce a settled choice of plan, design or policy, distinct from a personal task commitment or proposal",
  commitment:
    "have someone personally accept ownership of a task, not merely report a group decision",
  correction: "correct or reverse something said earlier",
  agreement: "explicitly agree with another speaker",
  objection: "explicitly disagree with a position, not just flag a risk",
  question: "ask for information or an answer",
  answer: "answer a previous question",
  risk: "raise a risk, constraint or possible negative outcome",
  fact: "add a standalone factual observation unrelated to any plans, decisions, risks, questions or tasks",
  intention:
    "express a personal intention to act without a firm commitment, rather than a decision or a suggestion",
  other:
    "propose an idea, suggest a change or request a new feature, even if phrased as a question",
};

export function decisionQuestions(threads: string[]) {
  return [
    {
      name: "skip",
      instructions:
        "Is the new turn ONLY greeting, filler or meeting logistics, with no substantive reply, request or idea?",
    },
    {
      name: "wake",
      instructions:
        "Does the new turn possibly contradict or reverse an earlier decision, claim or commitment?",
    },
    ...EXPECTS.map((name) => ({ name, instructions: `Does the new turn ${signals[name]}?` })),
    ...threads.map((name) => ({
      name,
      instructions: `Does the new turn respond to or concern open thread ${name}?`,
    })),
  ];
}

export const instructions = `You triage turns of a live meeting for a system that builds a knowledge graph of it. You never write to the graph. You only decide how soon a turn deserves a closer look. Answer with JSON only.

route:
- extract_now: a new decision, a commitment (someone takes something on), a correction, or a reversal of something said earlier.
- batch: agreement or objection, facts, questions, answers, risks, intentions.
- skip: greetings, filler, audio or screen-sharing logistics, small talk with nothing in it.
When unsure, choose batch. Never skip a reply to a question or to an open thread. A short "yes, agreed" or "no, that won't work" about an open thread is never filler.

expects: list every kind of content the turn holds. These select the specialists who will read it. For a decision with a risk include both "decision" and "risk". Use "commitment" when someone takes ownership. Include "other" if the available kinds do not cover everything, so a general reader checks the whole turn.
touches: the ids of the open threads the turn relates to. Use only ids from the list you are given.
wakeConnect: true when the turn may contradict, or reverse, an earlier decision, claim or commitment.`;
