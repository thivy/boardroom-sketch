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
export type ModelOption = { id: string; vision: boolean; name?: string; multiplier?: number };
export type ModelChoices = {
  workspace: string | null;
  /** Missing follows the item's default. Null explicitly keeps the recommendation. */
  overrides: Partial<Record<AgentRole, string | null>>;
};
export type ModelProfile = ModelChoices & { revision: number };
export type ModelUse = {
  role: AgentRole;
  model: string | null;
  source: "Recommended" | "Workspace" | "Item default" | "Custom";
  at: number;
};
export type ModelView = {
  account: string;
  profile: ModelProfile;
  options: ModelOption[];
  recommended: Partial<Record<AgentRole, string>>;
  recent: ModelUse[];
  problem?: string;
};
export interface ModelStore {
  exists(occurrenceId: number): boolean;
  get(account: string, occurrenceId: number): ModelProfile;
  save(account: string, occurrenceId: number, profile: ModelProfile): boolean;
  record(account: string, occurrenceId: number, use: ModelUse): void;
  recent(account: string, occurrenceId: number): ModelUse[];
}
export const modelChoice = (profile: ModelChoices, role: AgentRole) =>
  profile.overrides[role] === undefined ? profile.workspace : profile.overrides[role];

export function modelProblem(profile: ModelChoices, role: AgentRole, options: ModelOption[]) {
  const id = modelChoice(profile, role);
  const supported = options.filter((option) => role !== "readPostIts" || option.vision);
  if (id === null) return supported.length ? undefined : "No suitable model available";
  if (!options.some((option) => option.id === id)) return `${id} is unavailable`;
  if (!supported.some((option) => option.id === id)) return `${id} cannot read photos`;
  return undefined;
}
