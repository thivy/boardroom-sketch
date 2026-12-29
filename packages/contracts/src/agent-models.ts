export const AGENT_ROLES = {
  triage: ["Triage", "Live meetings", "Prioritises each contribution. Runs frequently."],
  extract: [
    "Extract",
    "Live meetings",
    "Finds topics, decisions and actions throughout a meeting.",
  ],
  connect: [
    "Connect",
    "Live meetings",
    "Checks connections between ideas as the meeting develops.",
  ],
  wrapUp: ["Wrap up", "Meeting review", "Reviews the conversation and writes the meeting summary."],
  compareTopics: [
    "Compare topics",
    "Recurring meetings",
    "Matches subjects across earlier meetings.",
  ],
  findThemes: ["Find themes", "Recurring meetings", "Explains recurring concerns across a series."],
  ask: ["Ask", "Ask", "Answers questions from the transcript."],
  nudge: ["Nudge", "Think aloud", "Offers a short question when you pause."],
  readPostIts: [
    "Read Post-its",
    "Visual notes",
    "Reads sticky notes, headings and drawings in board photos. Requires vision.",
  ],
  assessIdea: ["Assess idea", "Prototypes", "Identifies ideas worth trying as demos."],
  writeBrief: ["Write brief", "Prototypes", "Plans an interactive demo, not the meeting Brief."],
  buildDemo: ["Build demo", "Prototypes", "Writes code for prototypes, revisions and repairs."],
  listen: ["Listen", "Prototypes", "Finds changes requested during a presentation."],
} as const;

export type AgentRole = keyof typeof AGENT_ROLES;
export class ModelUnavailableError extends Error {}
export const agentRoles = Object.keys(AGENT_ROLES) as AgentRole[];
export const DEFAULT_MODEL = "claude-sonnet-5.6";
export type ModelOption = {
  id: string;
  vision: boolean;
  name?: string;
  decision?: { isDefault: boolean };
  multiplier?: number;
  efforts?: string[];
  defaultEffort?: string;
};
export type ModelChoices = {
  workspace: string | null;
  overrides: Partial<Record<AgentRole, string>>;
  effort?: string;
  efforts?: Partial<Record<AgentRole, string>>;
};
export type ModelProfile = ModelChoices & { revision: number; inherited?: ModelChoices };
export type ModelUse = {
  role: AgentRole;
  model: string | null;
  effort?: string;
  source: "Recommended" | "Workspace" | "Item default" | "Custom" | "Decision model";
  at: number;
};
export type ModelView = {
  account: string;
  profile: ModelProfile;
  options: ModelOption[];
  recent: ModelUse[];
  problem?: string;
};
export interface ModelStore {
  exists(occurrenceId: number): boolean;
  get(account: string, occurrenceId: number | null): ModelProfile;
  save(account: string, occurrenceId: number | null, profile: ModelProfile): boolean;
  record(account: string, occurrenceId: number, use: ModelUse): void;
  recent(account: string, occurrenceId: number): ModelUse[];
}
export type AgentModelChoices = ModelChoices & { inherited?: ModelChoices };
export const modelChoice = (profile: AgentModelChoices, role?: AgentRole) =>
  (role && profile.overrides[role]) ??
  profile.workspace ??
  (role && profile.inherited?.overrides[role]) ??
  profile.inherited?.workspace ??
  DEFAULT_MODEL;

export const supportsDecisions = (role?: AgentRole) =>
  role === "triage" || role === "compareTopics" || role === "assessIdea";

export function resolveAgentModels(
  profile: AgentModelChoices,
  role: AgentRole | undefined,
  options: ModelOption[],
) {
  const override =
    role &&
    (profile.overrides[role] ??
      (profile.workspace === null ? profile.inherited?.overrides[role] : undefined));
  const decision = supportsDecisions(role)
    ? options.find((o) => o.decision && (override ? o.id === override : o.decision.isDefault))
    : undefined;
  // Decision models cannot open the chat session used for fallback or final assessment.
  const chat = modelChoice(profile, decision ? undefined : role);
  return { chat, decision };
}

export const effortChoice = (profile: AgentModelChoices, role?: AgentRole) =>
  (role && profile.efforts?.[role]) ??
  profile.effort ??
  (role && profile.inherited?.efforts?.[role]) ??
  profile.inherited?.effort;

export function resolvedEffort(
  profile: AgentModelChoices,
  role: AgentRole | undefined,
  option: ModelOption,
) {
  const requested = effortChoice(profile, role);
  if (!option.efforts?.length) return undefined;
  return (
    requested ??
    (option.efforts.includes("medium")
      ? "medium"
      : option.defaultEffort && option.efforts.includes(option.defaultEffort)
        ? option.defaultEffort
        : undefined)
  );
}

export function isAuto(value: string) {
  return value.trim().toLowerCase() === "auto";
}

export function modelProblem(
  profile: AgentModelChoices,
  role: AgentRole | undefined,
  options: ModelOption[],
) {
  const { chat: id } = resolveAgentModels(profile, role, options);
  const option = options.find((option) => option.id === id);
  if (!option || isAuto(id)) return `${id} is unavailable`;
  if (option.decision) return `${id} cannot be used as a chat model`;
  if (role === "readPostIts" && !option.vision) return `${id} cannot read photos`;
  const explicit = role ? profile.efforts?.[role] : profile.effort;
  const effort = explicit ?? resolvedEffort(profile, role, option);
  if (effort && !option.efforts?.includes(effort))
    return `${id} does not support ${effort} reasoning`;
  return undefined;
}
