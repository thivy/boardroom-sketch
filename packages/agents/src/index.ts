export { boardMark, region } from "@app/agents/read-post-its/schema";
export { RetryTriageWithChat } from "@app/agents/triage/schema";
export type { BuildTask } from "@app/agents/build-demo/prompt";
export type { Labels, LabelledLine } from "@app/agents/shared/labels";
export type { Aliases } from "@app/agents/shared/context";

export type Agents = ReturnType<typeof import("@app/agents/copilot").agentsFor>;
export type OpenAgents<Name extends keyof Agents> = (
  occurrenceId?: number,
  live?: boolean,
) => Promise<Pick<Agents, Name>>;
export type AgentResult<Name extends Exclude<keyof Agents, "ask" | "buildDemo">> = Awaited<
  ReturnType<Agents[Name]>
>["value"];
