import {
  OUTCOMES,
  headlineOf,
  outcomeOf,
  type KnownSpeaker,
  type LibraryStore,
  type NodeType,
  type Occurrence,
  type OpenAction,
  type Origin,
  type Outcome,
  type PersonRole,
  type SearchHit,
  type SketchPage,
  type SketchStroke,
  type TranscriptStore,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate } from "./database";
import { graphMigration } from "./graph-schema";
import { pocsMigration } from "./pocs";
import { transcriptsMigration } from "./transcripts-schema";

/** Strokes in a thumbnail. Past this they only darken the page. */
const MAX_STROKES = 90;
const MAX_HITS = 60;

type NodeRow = {
  occurrence_id: number;
  id: string;
  type: NodeType;
  status: string;
  title: string;
  origin: Origin;
  attrs: string;
  topic: string | null;
};

const HIT_OF: Partial<Record<NodeType, SearchHit["kind"]>> = {
  topic: "topic",
  decision: "decision",
  action: "action",
};

const DAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const group = <T extends { occurrence_id: number }>(rows: T[]) =>
  Map.groupBy(rows, (row) => row.occurrence_id);

/** Reads across every meeting, for the sketchbook, search and "my actions". */
export function librarySqlite(db: Database, transcripts: TranscriptStore): LibraryStore {
  migrate(db, transcriptsMigration);
  migrate(db, graphMigration);
  migrate(db, pocsMigration);

  const LIVE = `
    FROM graph_nodes n
    JOIN graphs g ON g.id = n.graph_id AND g.state = 'current'
    JOIN occurrences o ON o.id = g.occurrence_id AND o.deleted_at IS NULL
    LEFT JOIN graph_nodes t ON t.id = n.topic_id
    WHERE n.deleted_at IS NULL AND n.merged_into IS NULL`;
  const NODE_COLUMNS =
    "g.occurrence_id, n.id, n.type, n.status, n.title, n.origin, n.attrs, t.title AS topic";
  const liveNodes = db.prepare(`SELECT ${NODE_COLUMNS} ${LIVE} ORDER BY n.created_at, n.rowid`);
  const strokesOf = db.prepare(`
    SELECT DISTINCT g.occurrence_id, COALESCE(w.merged_into, w.id) AS node_id, c.speaker_id, c.id AS caption
    FROM graph_evidence v
    JOIN graph_ops op ON op.id = v.op_id
    JOIN graphs g ON g.id = op.graph_id AND g.state = 'current'
    JOIN graph_nodes w ON w.id = op.node_id
    JOIN captions c ON c.id = v.caption_id
    ORDER BY c.id`);
  const summaries = db.prepare(
    "SELECT occurrence_id, summary FROM graphs WHERE state = 'current' AND summary IS NOT NULL",
  );
  const pocCounts = db.prepare(
    "SELECT occurrence_id, COUNT(*) AS n FROM pocs WHERE state = 'ready' GROUP BY occurrence_id",
  );
  const ownersOf = db.prepare(`
    SELECT np.speaker_id, p.name AS speaker, np.role
    FROM graph_node_person np JOIN speakers p ON p.id = np.speaker_id
    WHERE np.node_id = ? AND np.role = 'owner' ORDER BY np.created_at`);
  const searchLines = db.prepare(`
    SELECT s.occurrence_id, c.session_id, c.source_id, c.text, p.name AS speaker
    FROM captions c
    JOIN sessions s ON s.id = c.session_id
    JOIN occurrences o ON o.id = s.occurrence_id AND o.deleted_at IS NULL
    JOIN speakers p ON p.id = c.speaker_id
    WHERE c.text LIKE ? ESCAPE '!' ORDER BY c.id DESC LIMIT ${MAX_HITS}`);
  const searchNodes = db.prepare(`
    SELECT ${NODE_COLUMNS} ${LIVE} AND n.title LIKE ? ESCAPE '!'
    ORDER BY n.created_at DESC LIMIT ${MAX_HITS}`);
  const searchPocs = db.prepare(`
    SELECT p.occurrence_id, p.title FROM pocs p
    JOIN occurrences o ON o.id = p.occurrence_id AND o.deleted_at IS NULL
    WHERE p.state = 'ready' AND p.title LIKE ? ESCAPE '!' ORDER BY p.id DESC LIMIT ${MAX_HITS}`);
  const allSpeakers = db.prepare(`
    SELECT c.speaker_id AS key, p.name, COUNT(DISTINCT s.occurrence_id) AS occurrences
    FROM captions c
    JOIN sessions s ON s.id = c.session_id
    JOIN occurrences o ON o.id = s.occurrence_id AND o.deleted_at IS NULL
    JOIN speakers p ON p.id = c.speaker_id
    WHERE p.name <> ''
    GROUP BY c.speaker_id ORDER BY occurrences DESC, p.name`);

  return {
    async pages() {
      const occurrences = await transcripts.listOccurrences();
      const nodesBy = group(liveNodes.all() as NodeRow[]);
      const strokesBy = group(
        strokesOf.all() as { occurrence_id: number; node_id: string; speaker_id: string }[],
      );
      const summaryBy = new Map(
        (summaries.all() as { occurrence_id: number; summary: string }[]).map((row) => [
          row.occurrence_id,
          (JSON.parse(row.summary) as { text: string }).text,
        ]),
      );
      const pocsBy = new Map(
        (pocCounts.all() as { occurrence_id: number; n: number }[]).map((row) => [
          row.occurrence_id,
          row.n,
        ]),
      );
      const series = Map.groupBy(occurrences, (item) => item.meetingId);

      return occurrences.map((occurrence): SketchPage => {
        const nodes = nodesBy.get(occurrence.id) ?? [];
        const items = nodes.filter((node) => node.type !== "topic" && node.type !== "entity");
        const byId = new Map(items.map((node) => [node.id, node]));
        const seat = new Map(occurrence.speakers.map((speaker, index) => [speaker.key, index]));
        const outcomes = Object.fromEntries(OUTCOMES.map((name) => [name, 0])) as Record<
          Outcome,
          number
        >;
        for (const item of items) outcomes[outcomeOf(item.status)]++;

        const strokes: SketchStroke[] = [];
        for (const stroke of strokesBy.get(occurrence.id) ?? []) {
          const node = byId.get(stroke.node_id);
          if (!node) continue;
          strokes.push({
            speaker: seat.get(stroke.speaker_id) ?? 0,
            topic: node.topic,
            type: node.type,
            outcome: outcomeOf(node.status),
          });
          if (strokes.length === MAX_STROKES) break;
        }

        return {
          occurrence,
          hasGraph: nodes.length > 0,
          headline: headlineOf(items),
          outcomes,
          strokes,
          topics: nodes.filter((node) => node.type === "topic").map((node) => node.title),
          decisions: items
            .filter((node) => node.type === "decision" && outcomeOf(node.status) === "agreed")
            .map((node) => node.title),
          pocs: pocsBy.get(occurrence.id) ?? 0,
          inSeries: series.get(occurrence.meetingId)?.length ?? 1,
          summary: summaryBy.get(occurrence.id) ?? null,
        };
      });
    },

    async search(query) {
      const wanted = query.trim().toLowerCase();
      if (!wanted) return [];
      const pattern = `%${wanted.replace(/[!%_]/g, (char) => `!${char}`)}%`;
      const occurrences = await transcripts.listOccurrences();
      const byId = new Map(occurrences.map((item) => [item.id, item]));
      const hit = (
        occurrenceId: number,
        rest: Omit<SearchHit, "occurrenceId" | "occurrenceTitle" | "startedAt">,
      ): SearchHit => {
        const { title, startedAt } = byId.get(occurrenceId) as Occurrence;
        return { occurrenceId, occurrenceTitle: title, startedAt, ...rest };
      };

      const hits: SearchHit[] = [];
      for (const item of occurrences) {
        const day = DAY.format(item.startedAt);
        if (item.title.toLowerCase().includes(wanted) || day.toLowerCase().includes(wanted)) {
          hits.push(hit(item.id, { kind: "meeting", text: day }));
        }
        for (const speaker of item.speakers) {
          if (speaker.name.toLowerCase().includes(wanted)) {
            hits.push(hit(item.id, { kind: "person", text: speaker.name }));
          }
        }
      }
      for (const row of searchNodes.all(pattern) as NodeRow[]) {
        const kind = HIT_OF[row.type] ?? "item";
        hits.push(hit(row.occurrence_id, { kind, text: row.title, nodeId: row.id }));
      }
      for (const row of searchPocs.all(pattern) as { occurrence_id: number; title: string }[]) {
        hits.push(hit(row.occurrence_id, { kind: "poc", text: row.title }));
      }
      const lines = searchLines.all(pattern) as {
        occurrence_id: number;
        session_id: number;
        source_id: string;
        text: string;
        speaker: string;
      }[];
      for (const row of lines) {
        hits.push(
          hit(row.occurrence_id, {
            kind: "line",
            text: `${row.speaker || "Unknown speaker"}: ${row.text}`,
            sessionId: row.session_id,
            captionId: row.source_id,
          }),
        );
      }
      return hits;
    },

    async openActions() {
      const byId = new Map((await transcripts.listOccurrences()).map((item) => [item.id, item]));
      return (liveNodes.all() as NodeRow[])
        .filter((row) => row.type === "action" && row.status !== "done" && row.status !== "dropped")
        .map((row): OpenAction => {
          const occurrence = byId.get(row.occurrence_id) as Occurrence;
          const owners = ownersOf.all(row.id) as {
            speaker_id: string;
            speaker: string;
            role: PersonRole;
          }[];
          return {
            nodeId: row.id,
            title: row.title,
            status: row.status,
            due: (JSON.parse(row.attrs) as { dueText?: string }).dueText ?? null,
            owners: owners.map((owner) => ({
              speakerId: owner.speaker_id.startsWith("name:") ? "" : owner.speaker_id,
              speaker: owner.speaker,
              role: owner.role,
            })),
            occurrenceId: occurrence.id,
            occurrenceTitle: occurrence.title,
            startedAt: occurrence.startedAt,
          };
        })
        .sort((a, b) => b.startedAt - a.startedAt);
    },

    async speakers() {
      return allSpeakers.all() as KnownSpeaker[];
    },
  };
}
