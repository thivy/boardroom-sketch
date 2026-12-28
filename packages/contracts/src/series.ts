import type { NodeType } from "@app/contracts/graph-vocabulary";

/** A node of some occurrence in a series, as the steps that compare occurrences see it. */
export type SeriesNode = {
  occurrenceId: number;
  startedAt: number;
  rootId: string;
  nodeId: string;
  type: NodeType;
  status: string;
  title: string;
  topicRoot: string | null;
};

/** An old line showing through the page: what a returning topic led to last time. */
export type Echo = {
  id: number;
  /** The topic now. */
  topicRoot: string;
  occurrenceId: number;
  /** What was said before, and when. */
  past: SeriesNode;
};

export type ThemeTopic = {
  occurrenceId: number;
  startedAt: number;
  topicRoot: string;
  title: string;
};

/** A pattern the app sees across topics. Always its own conclusion, so it always says why. */
export type Theme = {
  id: number;
  title: string;
  reason: string;
  topics: ThemeTopic[];
};

/** What the last occurrence left open, to start the next one with. */
export type LeftOpen = { occurrenceId: number; startedAt: number; items: SeriesNode[] };

/** What belongs to a series rather than to any one graph. */
export interface SeriesStore {
  /** Live nodes of the current graphs of a series, oldest occurrence first. */
  nodes(meetingId: string): Promise<SeriesNode[]>;
  /** Two topics in different occurrences are the same subject. Ignored when a person said they are not. */
  linkTopics(meetingId: string, a: string, b: string): Promise<void>;
  /** A person said two topics have nothing to do with each other; they are never suggested again. */
  rejectLink(meetingId: string, a: string, b: string): Promise<void>;
  /** Past outcomes of the topics in an occurrence. */
  echoes(occurrenceId: number): Promise<Echo[]>;
  /** Topics already compared, so a comparison is never paid for twice. */
  linkedOrRejected(meetingId: string): Promise<{ a: string; b: string }[]>;
  themes(meetingId: string): Promise<Theme[]>;
  replaceThemes(
    meetingId: string,
    themes: { title: string; reason: string; topicRoots: string[] }[],
  ): Promise<void>;
  leftOpen(occurrenceId: number): Promise<LeftOpen | undefined>;
}
