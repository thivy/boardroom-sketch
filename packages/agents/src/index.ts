import { ask } from "./ask/agent";
import { assessIdea } from "./assess-idea/agent";
import { buildDemo } from "./build-demo/agent";
import { compareTopics } from "./compare-topics/agent";
import { connect } from "./connect/agent";
import { extract } from "./extract/agent";
import { findThemes } from "./find-themes/agent";
import { listen } from "./listen/agent";
import { nudge } from "./nudge/agent";
import { readPostIts } from "./read-post-its/agent";
import { triage } from "./triage/agent";
import { wrapUp } from "./wrap-up/agent";
import { writeBrief } from "./write-brief/agent";

export { region } from "./read-post-its/schema";

/** Account-independent presets. Only the app wiring loads the SDK via @app/agents/copilot. */
export const agents = {
  triage,
  extract,
  connect,
  wrapUp,
  compareTopics,
  findThemes,
  nudge,
  readPostIts,
  assessIdea,
  writeBrief,
  listen,
  buildDemo,
  ask,
} as const;

type StructuredAgents = Omit<typeof agents, "ask" | "buildDemo">;
export type AgentResult<Name extends keyof StructuredAgents> = Awaited<
  ReturnType<StructuredAgents[Name]["run"]>
>["value"];
