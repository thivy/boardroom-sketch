import type { Outcome } from "@app/contracts/graph-vocabulary";
import type { NoteLink } from "@app/contracts/visual-notes";

export const POC_STATES = [
  /** Waiting for an earlier build. */
  "queued",
  /** Writing down what to build. */
  "briefing",
  /** Writing the page. */
  "building",
  /** Being read by the server for anything that is not allowed. */
  "checking",
  /** Waiting for the app to open it in a hidden frame and listen for errors. */
  "testing",
  "repairing",
  "ready",
  "failed",
  "cancelled",
] as const;
export type PocState = (typeof POC_STATES)[number];

/** What a builder is told to make: written from the quotes, before any code. */
export type PocBrief = {
  title: string;
  audience: string;
  /** What a person can do with it. */
  does: string[];
  mainScreen: string;
  /** Guesses that nobody in the meeting said. */
  assumptions: string[];
  /** How it should look, so a hospital does not look like a game shop. */
  look: string;
  unchanged?: string;
};

export type PocProgress = {
  doing: string;
  written: number;
  brief?: PocBrief | null;
};

type PinSource = {
  ref: string;
  noteId: string;
  pinId: string;
  evidence: NoteLink["target"][];
};

/**
 * Points a part of a prototype at a transcript line. The page only carries `ref`; the words are looked
 * up when they are shown, so a downloaded copy never says who said what.
 */
export type PocReference = { ref: string; sessionId: number; captionId: string };

export type IdeaSnapshot = {
  title: string;
  notes: string;
  requirements: string[];
  open: string[];
  conflicts: string[];
  evidence: string[];
};

export type PocIdea = {
  rootId: string;
  roots: string[];
  why: string;
  snapshot: IdeaSnapshot;
  revision: string;
  quotes: { speaker: string; quote: string; sessionId: number; captionId: string }[];
  note?: { noteId: string; pinId: string };
  related?: string;
  pocId?: number;
  changes: string[];
};

export type PocVersion = {
  id: number;
  pocId: number;
  version: number;
  /** What was asked for; null for the first version. */
  request: string | null;
  brief: PocBrief | null;
  snapshot?: IdeaSnapshot;
  references: PocReference[];
  pins: PinSource[];
  model: string | null;
  /** How long it took to write. */
  durationMs: number | null;
  /** `testing` until the app has opened it; only `ready` ones are shown. */
  state: "testing" | "ready" | "failed";
  createdAt: number;
};

export type Poc = {
  id: number;
  occurrenceId: number | null;
  /** A standalone build can be retried before it has a first working version. */
  draft: { brief: PocBrief; pins: PinSource[] } | null;
  title: string;
  /** Why it was built, in a sentence: "Built because Dana and Raj spent four minutes on this". */
  why: string;
  origin: "asked" | "automatic";
  state: PocState;
  /** Why it failed, in words a person can use. */
  error: string | null;
  /** The ideas behind it, by the `rootId` of their graph nodes. */
  ideas: string[];
  /** How its first idea landed; a prototype dims with an idea that was dropped. */
  ideaOutcome: Outcome | null;
  /** The idea was edited after the last build started. */
  moved: boolean;
  /** Newest first. */
  versions: PocVersion[];
  createdAt: number;
  updatedAt: number;
};

export type IdeaEdit = { title?: string; notes?: string; dismissed?: boolean; link?: string };

export type PocSuggestion = {
  occurrenceId: number;
  rootId: string;
  verdict: "strong" | "possible" | "no";
  why: string;
  context?: {
    parent?: string;
    related?: string;
    open?: string[];
    conflict?: boolean;
    note?: { noteId: string; pinId: string };
    fingerprint?: string;
  };
  edit?: IdeaEdit;
};

export type PocTestQueue = {
  active: boolean;
  waiting: { id: number; title: string; versionId: number; version: number } | null;
};

export interface PocStore {
  list(filter?: { occurrenceId?: number }): Promise<Poc[]>;
  testQueue(): Promise<PocTestQueue>;
  get(id: number): Promise<Poc | undefined>;
  create(input: {
    occurrenceId: number | null;
    draft?: Poc["draft"];
    title: string;
    why: string;
    origin: Poc["origin"];
    ideas: string[];
  }): Promise<Poc>;
  update(
    id: number,
    changes: Partial<Pick<Poc, "title" | "why" | "state" | "error" | "moved">>,
  ): Promise<Poc | undefined>;
  addIdea(id: number, rootId: string): Promise<void>;
  addVersion(input: {
    pocId: number;
    request: string | null;
    brief: PocBrief;
    snapshot?: IdeaSnapshot;
    references: PocReference[];
    pins?: PinSource[];
    html: string;
    model: string | null;
    durationMs: number | null;
  }): Promise<PocVersion>;
  setVersionState(versionId: number, state: PocVersion["state"]): Promise<void>;
  html(versionId: number): Promise<string | undefined>;
  remove(id: number): Promise<void>;
  /** Builds that were going when the server stopped, so they can be marked rather than left hanging. */
  unfinished(): Promise<Poc[]>;

  suggestions(occurrenceId: number): Promise<PocSuggestion[]>;
  saveSuggestion(suggestion: PocSuggestion): Promise<void>;
  editSuggestion(occurrenceId: number, rootId: string, edit: IdeaEdit): Promise<void>;
}

/**
 * Told when the graph gains or changes ideas, so prototypes can be built from them. The graph and the
 * prototypes are separate features; the app connects the two through this.
 */
export interface IdeaObserver {
  /** The graph was written to. `live` while the meeting is still going. */
  changed(event: { occurrenceId: number; graphId: number; live: boolean }): void;
  /** The meeting is over and its graph is complete. */
  settled(event: { occurrenceId: number; graphId: number }): void;
}
