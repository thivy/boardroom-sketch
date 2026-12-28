import type { CommandResult, GraphCommand } from "@app/contracts/graph";

export type BoardRole =
  | "triage"
  | "theme"
  | "topic"
  | "action"
  | "decision"
  | "question"
  | "risk"
  | "idea"
  | "connect"
  | "wrap_up"
  | "extract";
export type BoardInput = {
  graphId: number;
  occurrenceId: number;
  sessionId: number;
  account: string;
  role: BoardRole;
  card: string;
  revision: string;
  item: string;
  parent?: number;
  title: string;
  evidence: string[];
  payload: string;
};
export type Assignment = BoardInput & {
  id: number;
  state: "queued" | "running" | "completed" | "failed" | "superseded";
  attempts: number;
  started: number | null;
  finished: number | null;
  model?: string;
  result?: string;
  error?: string;
  accepted: number;
  rejected: string[];
};
export type BoardEntry = Omit<Assignment, "account" | "payload"> & { lines?: string[] };
export type BoardSnapshot = { graphId: number; entries: BoardEntry[]; now: number };
export type BoardActivity = {
  graphId: number;
  active: Partial<Record<BoardRole, number>>;
  pending: boolean;
  accepted: number;
};
export type BoardOutput = Pick<Assignment, "result" | "model" | "rejected"> & { summary?: string };
export interface AgentBoard {
  enqueue(inputs: BoardInput[]): Assignment[];
  list(graphId: number, item?: string): Assignment[];
  calls(graphId: number, sessionId: number): number;
  pending(): Assignment[];
  claim(id: number): Assignment | undefined;
  fail(job: Assignment, error: string, retry: boolean): void;
  retry(id: number): boolean;
  supersede(job: Assignment): void;
  complete(
    job: Assignment,
    output: BoardOutput,
    commands: GraphCommand[],
    children: (results: CommandResult[]) => BoardInput[],
  ): CommandResult[] | undefined;
}
