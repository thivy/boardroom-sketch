import type { PersonRef, RemovedNode, Turn } from "@app/contracts";
import type { Aliases } from "@app/agents/shared/context";
export type LabelledLine = {
  sessionId: number;
  captionId: string;
  text: string;
  speaker: PersonRef;
};

export type Labels = {
  /** Caption lines by label (`c1`...). */
  lines: Map<string, LabelledLine>;
  /** People by label (`s1`...). */
  people: Map<string, PersonRef>;
  aliases: Aliases;
};

/** The turns as a prompt lists them, with a label on every line and person. */
export function labelTurns(turns: Turn[], aliases: Aliases) {
  const labels: Labels = { lines: new Map(), people: new Map(), aliases };
  const known = new Map<string, string>();
  const text = turns.flatMap((turn) => {
    const person = { speakerId: turn.speakerId, speaker: turn.speaker };
    const key = turn.speakerId || `name:${turn.speaker}`;
    if (!known.has(key)) {
      const label = `s${known.size + 1}`;
      known.set(key, label);
      labels.people.set(label, person);
    }
    return turn.lines.map((line) => {
      const label = `c${labels.lines.size + 1}`;
      labels.lines.set(label, {
        sessionId: turn.sessionId,
        captionId: line.id,
        text: line.text,
        speaker: person,
      });
      return `[${label}] ${turn.speaker || "Someone"}: ${line.text.trim()}`;
    });
  });
  const people = [...labels.people].map(
    ([label, person]) => `${label} ${person.speaker || "Someone"}`,
  );
  return { labels, text, people };
}

export const orNone = (lines: string[]) => (lines.length > 0 ? lines : ["(none)"]);

export const describeRemoved = (removed: readonly RemovedNode[]) =>
  removed.map((item) => `${item.type} "${item.title}"`);
