import type { Headline, NodeType, Outcome } from "@app/contracts/graph-vocabulary";
import type { NodePerson } from "@app/contracts/graph";
import type { Occurrence } from "@app/contracts/transcripts";

/** One line of a page's thumbnail: who said it (by position), what it was about, where it landed. */
export type SketchStroke = [speaker: number, topic: number, type: NodeType, outcome: Outcome];

export type LibraryEntry = {
  occurrence: Pick<Occurrence, "id" | "kind" | "title" | "startedAt" | "endedAt"> & {
    /** Time of import for uploaded transcripts, start time otherwise. */
    listedAt: number;
  };
  decisions: string[];
};

/** An occurrence as the sketchbook shows it. */
export type SketchPage = LibraryEntry & {
  durationMs: number;
  captionCount: number;
  speakerCount: number;
  hasGraph: boolean;
  headline: Headline;
  itemCount: number;
  /** Enough strokes to draw the page so it can be recognised, not all of them. */
  strokes: SketchStroke[];
  topics: string[];
  pocs: number;
  /** How many occurrences its series has. */
  inSeries: number;
  summary: string | null;
};

export type LibraryOptions = {
  kind?: Occurrence["kind"];
  list: boolean;
  /** The cursor's startedAt is the library sort time, not a caption timestamp. */
  before?: Pick<Occurrence, "startedAt" | "id">;
};

export type LibraryBatch = {
  pages: SketchPage[];
  total: number;
  next: LibraryOptions["before"] | null;
};

export type SearchHit = {
  occurrenceId: number;
  occurrenceTitle: string;
  startedAt: number;
  kind: "meeting" | "person" | "topic" | "decision" | "action" | "item" | "line" | "poc";
  text: string;
  /** For an item, its node; for a line, where it is in the transcript. */
  nodeId?: string;
  sessionId?: number;
  captionId?: string;
};

export type OpenAction = {
  nodeId: string;
  title: string;
  status: string;
  due: string | null;
  owners: NodePerson[];
  occurrenceId: number;
  occurrenceTitle: string;
  startedAt: number;
};

export type KnownSpeaker = { key: string; name: string; occurrences: number };

/** Reads across every meeting. It changes nothing. */
export interface LibraryStore {
  index(scope: "recent" | "connections"): Promise<LibraryEntry[]>;
  pages(options: LibraryOptions): Promise<LibraryBatch>;
  search(query: string): Promise<SearchHit[]>;
  /** Actions nobody has finished, newest meeting first. */
  openActions(): Promise<OpenAction[]>;
  /** Everyone who has spoken, most often seen first. */
  speakers(): Promise<KnownSpeaker[]>;
}
