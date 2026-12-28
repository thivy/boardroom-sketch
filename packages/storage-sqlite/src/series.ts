import {
  isInPencil,
  outcomeOf,
  type Echo,
  type LeftOpen,
  type NodeType,
  type SeriesNode,
  type SeriesStore,
  type Theme,
  type ThemeTopic,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate, type Migration } from "@app/storage-sqlite/database";
import { graphMigration } from "@app/storage-sqlite/graph-schema";
import { inTransaction } from "@app/storage-sqlite/graph-statements";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

/** Append a step to change the schema; never edit one that has shipped. */
export const seriesMigration: Migration = {
  module: "series",
  steps: [
    `
    CREATE TABLE topic_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      a_root TEXT NOT NULL,
      b_root TEXT NOT NULL,
      rejected INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE (a_root, b_root),
      CHECK (a_root < b_root)
    );
    CREATE INDEX topic_links_by_meeting ON topic_links(meeting_id);

    CREATE TABLE themes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE theme_topics (
      theme_id INTEGER NOT NULL REFERENCES themes(id) ON DELETE CASCADE,
      topic_root TEXT NOT NULL,
      PRIMARY KEY (theme_id, topic_root)
    );
    `,
  ],
};

type NodeRow = {
  occurrence_id: number;
  started_at: number;
  root_id: string;
  id: string;
  type: NodeType;
  status: string;
  title: string;
  topic_root: string | null;
};

type LinkRow = { id: number; a_root: string; b_root: string; rejected: number };

const toNode = (row: NodeRow): SeriesNode => ({
  occurrenceId: row.occurrence_id,
  startedAt: row.started_at,
  rootId: row.root_id,
  nodeId: row.id,
  type: row.type,
  status: row.status,
  title: row.title,
  topicRoot: row.topic_root,
});

const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

/** What an old topic is remembered for: a decision first, then anything else that landed. */
const WEIGHT: Partial<Record<NodeType, number>> = { decision: 3, action: 2, proposal: 1, risk: 1 };

/** Keeps what belongs to a series of meetings in the shared database. */
export function seriesSqlite(db: Database): SeriesStore {
  migrate(db, transcriptsMigration);
  migrate(db, graphMigration);
  migrate(db, seriesMigration);

  const nodesOf = db.prepare(`
    SELECT o.id AS occurrence_id, o.started_at, n.root_id, n.id, n.type, n.status, n.title,
      t.root_id AS topic_root
    FROM graph_nodes n
    JOIN graphs g ON g.id = n.graph_id AND g.state = 'current'
    JOIN occurrences o ON o.id = g.occurrence_id AND o.deleted_at IS NULL
    LEFT JOIN graph_nodes t ON t.id = n.topic_id
    WHERE o.meeting_id = ? AND n.deleted_at IS NULL AND n.merged_into IS NULL
    ORDER BY o.started_at, o.id, n.created_at, n.rowid`);
  const insertLink = db.prepare(`
    INSERT INTO topic_links (meeting_id, a_root, b_root, rejected, created_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(a_root, b_root) DO UPDATE SET rejected = MAX(rejected, excluded.rejected)`);
  const linksOf = db.prepare(
    "SELECT id, a_root, b_root, rejected FROM topic_links WHERE meeting_id = ? ORDER BY id",
  );
  const occurrenceAt = db.prepare(
    "SELECT meeting_id, started_at FROM occurrences WHERE id = ? AND deleted_at IS NULL",
  );
  const themesOf = db.prepare(
    "SELECT id, title, reason FROM themes WHERE meeting_id = ? ORDER BY id",
  );
  const topicsOf = db.prepare("SELECT topic_root FROM theme_topics WHERE theme_id = ?");
  const clearThemes = db.prepare("DELETE FROM themes WHERE meeting_id = ?");
  const insertTheme = db.prepare(
    "INSERT INTO themes (meeting_id, title, reason, created_at) VALUES (?, ?, ?, ?) RETURNING id",
  );
  const insertThemeTopic = db.prepare(
    "INSERT OR IGNORE INTO theme_topics (theme_id, topic_root) VALUES (?, ?)",
  );

  const seriesNodes = (meetingId: string) => (nodesOf.all(meetingId) as NodeRow[]).map(toNode);
  const find = (occurrenceId: number) =>
    occurrenceAt.get(occurrenceId) as { meeting_id: string; started_at: number } | null;

  return {
    async nodes(meetingId) {
      return seriesNodes(meetingId);
    },

    async linkTopics(meetingId, a, b) {
      if (a !== b) insertLink.run(meetingId, ...pair(a, b), 0, Date.now());
    },

    async rejectLink(meetingId, a, b) {
      if (a !== b) insertLink.run(meetingId, ...pair(a, b), 1, Date.now());
    },

    async linkedOrRejected(meetingId) {
      return (linksOf.all(meetingId) as LinkRow[]).map((row) => ({ a: row.a_root, b: row.b_root }));
    },

    async echoes(occurrenceId) {
      const here = find(occurrenceId);
      if (!here) return [];
      const nodes = seriesNodes(here.meeting_id);
      const topics = new Map(
        nodes.filter((node) => node.type === "topic").map((node) => [node.rootId, node]),
      );
      // One echo a topic: the most recent time it came up.
      const latest = new Map<string, Echo>();
      for (const link of linksOf.all(here.meeting_id) as LinkRow[]) {
        if (link.rejected) continue;
        const ends = [topics.get(link.a_root), topics.get(link.b_root)];
        const now = ends.find((topic) => topic?.occurrenceId === occurrenceId);
        const before = ends.find((topic) => topic !== now);
        if (!now || !before || before.startedAt >= here.started_at) continue;
        const past = nodes
          .filter((node) => node.topicRoot === before.rootId && WEIGHT[node.type] !== undefined)
          .sort(
            (a, b) =>
              Number(outcomeOf(b.status) === "agreed") - Number(outcomeOf(a.status) === "agreed") ||
              WEIGHT[b.type]! - WEIGHT[a.type]!,
          )[0];
        const known = latest.get(now.rootId);
        if (known && known.past.startedAt >= before.startedAt) continue;
        latest.set(now.rootId, {
          id: link.id,
          topicRoot: now.rootId,
          occurrenceId,
          past: past ?? before,
        });
      }
      return [...latest.values()];
    },

    async themes(meetingId) {
      const topics = new Map(
        seriesNodes(meetingId)
          .filter((node) => node.type === "topic")
          .map((node) => [node.rootId, node]),
      );
      return (themesOf.all(meetingId) as { id: number; title: string; reason: string }[])
        .map((theme): Theme => ({
          ...theme,
          topics: (topicsOf.all(theme.id) as { topic_root: string }[])
            .map(({ topic_root }) => topics.get(topic_root))
            .filter((topic) => topic !== undefined)
            .map((topic): ThemeTopic => ({
              occurrenceId: topic.occurrenceId,
              startedAt: topic.startedAt,
              topicRoot: topic.rootId,
              title: topic.title,
            })),
        }))
        .filter((theme) => theme.topics.length >= 2);
    },

    async replaceThemes(meetingId, themes) {
      inTransaction(db, () => {
        clearThemes.run(meetingId);
        for (const { title, reason, topicRoots } of themes) {
          const { id } = insertTheme.get(meetingId, title, reason, Date.now()) as { id: number };
          for (const root of topicRoots) insertThemeTopic.run(id, root);
        }
      });
    },

    async leftOpen(occurrenceId): Promise<LeftOpen | undefined> {
      const here = find(occurrenceId);
      if (!here) return undefined;
      const earlier = seriesNodes(here.meeting_id).filter(
        (node) => node.startedAt < here.started_at,
      );
      const last = earlier.at(-1);
      if (!last) return undefined;
      return {
        occurrenceId: last.occurrenceId,
        startedAt: last.startedAt,
        items: earlier.filter(
          (node) =>
            node.occurrenceId === last.occurrenceId &&
            (isInPencil(node) || (node.type === "action" && node.status === "committed")),
        ),
      };
    },
  };
}
