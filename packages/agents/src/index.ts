export { boardMark, region } from "./read-post-its/schema";
export type { BuildTask } from "./build-demo/prompt";
export type { Labels, LabelledLine } from "./shared/labels";
export type { Aliases } from "./shared/context";

export type Agents = ReturnType<typeof import("./copilot").agentsFor>;
export type OpenAgents<Name extends keyof Agents> = (
  occurrenceId?: number,
  live?: boolean,
) => Promise<Pick<Agents, Name>>;
export type AgentResult<Name extends Exclude<keyof Agents, "ask" | "buildDemo">> = Awaited<
  ReturnType<Agents[Name]>
>["value"];
