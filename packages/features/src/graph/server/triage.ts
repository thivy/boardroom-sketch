import type { AgentResult, Aliases } from "@app/agents";
import type { Turn } from "@app/contracts";
export type Verdict = AgentResult<"triage">;

/** Only open threads shown to Triage can be touched. */
export function parseVerdict(value: Verdict, aliases: Aliases): Verdict {
  return {
    ...value,
    touches: value.touches
      .map((alias) => aliases.resolve(alias))
      .filter((id): id is string => id !== undefined),
  };
}

/**
 * The rules the code holds Triage to, whatever the model said: a reply to a question, or a turn that
 * touches an open thread, is never skipped. Returns the verdict and what was changed.
 */
export function holdToRules(
  verdict: Verdict,
  previous: Turn | undefined,
): { verdict: Verdict; overridden?: string } {
  if (verdict.route !== "skip") return { verdict };
  if (verdict.touches.length > 0) {
    return { verdict: { ...verdict, route: "batch" }, overridden: "skip touches an open thread" };
  }
  if (
    previous &&
    previous.lines
      .map((line) => line.text.trim())
      .join(" ")
      .trimEnd()
      .endsWith("?")
  ) {
    return { verdict: { ...verdict, route: "batch" }, overridden: "skip replies to a question" };
  }
  return { verdict };
}
