import type { Headline, NodeType, Outcome } from "./graph-vocabulary";
import type { NodePerson } from "./graph";
import type { Occurrence } from "./transcripts";

/** One line of a page's thumbnail: who said it (by position), what it was about, where it landed. */
export type SketchStroke = {
  speaker: number;
  topic: string | null;
  type: NodeType;
  outcome: Outcome;
};

/** An occurrence as the sketchbook shows it. */
export type SketchPage = {
  occurrence: Occurrence;
  hasGraph: boolean;
  headline: Headline;
  outcomes: Record<Outcome, number>;
  /** Enough strokes to draw the page so it can be recognised, not all of them. */
  strokes: SketchStroke[];
  topics: string[];
  /** Titles of decisions that were made. */
  decisions: string[];
  pocs: number;
  /** How many occurrences its series has. */
  inSeries: number;
  summary: string | null;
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
  pages(): Promise<SketchPage[]>;
  search(query: string): Promise<SearchHit[]>;
  /** Actions nobody has finished, newest meeting first. */
  openActions(): Promise<OpenAction[]>;
  /** Everyone who has spoken, most often seen first. */
  speakers(): Promise<KnownSpeaker[]>;
}
