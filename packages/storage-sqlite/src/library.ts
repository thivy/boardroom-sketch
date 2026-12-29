import {
  headlineOf,
  outcomeOf,
  type KnownSpeaker,
  type LibraryEntry,
  type LibraryStore,
  type NodeType,
  type Occurrence,
  type OpenAction,
  type Origin,
  type PersonRole,
  type SearchHit,
  type SketchPage,
  type SketchStroke,
  type TranscriptStore,
} from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate } from "@app/storage-sqlite/database";
import { graphMigration } from "@app/storage-sqlite/graph-schema";
import { pocsMigration } from "@app/storage-sqlite/pocs";
import { transcriptsMigration } from "@app/storage-sqlite/transcripts-schema";

/** Strokes in a thumbnail. Past this they only darken the page. */
const MAX_STROKES = 30;
const PAGE_SIZE = 12;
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

type EntryRow = LibraryEntry["occurrence"];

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
  const running = `EXISTS (SELECT 1 FROM sessions s WHERE s.occurrence_id = o.id AND s.ended_at IS NULL)`;
  const kind = `CASE WHEN EXISTS (SELECT 1 FROM sessions s WHERE s.occurrence_id = o.id) THEN o.kind ELSE 'empty' END`;
  const end = `COALESCE((SELECT MAX(ended_at) FROM sessions WHERE occurrence_id = o.id), o.started_at)`;
  // An import ends when it is saved. Its start is backdated by the duration of the transcript.
  const listedAt = `CASE WHEN o.meeting_id GLOB 'import:*' THEN ${end} ELSE o.started_at END`;
  const entries = `
    SELECT o.id, ${kind} AS kind, COALESCE(o.title, m.title) AS title, o.started_at AS startedAt,
      ${listedAt} AS listedAt, CASE WHEN ${running} THEN NULL ELSE ${end} END AS endedAt
    FROM occurrences o JOIN meetings m ON m.id = o.meeting_id WHERE o.deleted_at IS NULL`;
  const newest = "ORDER BY listedAt DESC, o.id DESC";
  const recent = db.prepare(`${entries} AND NOT ${running} ${newest} LIMIT 6`);
  const live = db.prepare(`${entries} AND ${running} ${newest}`);
  const all = db.prepare(`${entries} ${newest}`);
  const saved = `NOT ${running} AND (?1 IS NULL OR ${kind} = ?1)`;
  const total = db.prepare(
    `SELECT COUNT(*) AS n FROM occurrences o WHERE o.deleted_at IS NULL AND ${saved}`,
  );
  const batch = db.prepare(`${entries} AND ${saved}
    AND (?2 IS NULL OR (${listedAt}, o.id) < (?2, ?3)) ${newest} LIMIT ${PAGE_SIZE + 1}`);
  const metadata = db.prepare(`
    SELECT (SELECT COUNT(*) FROM occurrences WHERE meeting_id = o.meeting_id AND deleted_at IS NULL) AS inSeries,
      (SELECT COUNT(*) FROM pocs WHERE occurrence_id = o.id AND state = 'ready') AS pocs,
      COALESCE(SUM(COALESCE(s.ended_at, ?2) - s.started_at), 0) AS durationMs,
      COALESCE(SUM((SELECT COUNT(*) FROM captions WHERE session_id = s.id)), 0) AS captionCount
    FROM occurrences o LEFT JOIN sessions s ON s.occurrence_id = o.id WHERE o.id = ?1`);
  const cardNodes = db.prepare(`
    SELECT n.type, n.status, n.origin,
      CASE WHEN n.type IN ('topic','decision') THEN n.title END AS title
    FROM graphs g JOIN graph_nodes n ON n.graph_id = g.id
    WHERE g.occurrence_id = ? AND g.state = 'current' AND n.deleted_at IS NULL
      AND n.merged_into IS NULL ORDER BY n.created_at, n.rowid`);
  const decisionsOf = db.prepare(`SELECT g.occurrence_id, n.title, n.status ${LIVE}
    AND n.type = 'decision' ORDER BY n.created_at, n.rowid`);
  const speakersOf = db.prepare(`SELECT c.speaker_id FROM sessions s
    JOIN captions c ON c.session_id = s.id WHERE s.occurrence_id = ?
    GROUP BY c.speaker_id ORDER BY MIN(c.id)`);
  const strokesOf = db.prepare(`
    SELECT DISTINCT n.id, n.type, n.status, n.topic_id AS topic, c.speaker_id, c.id AS caption
    FROM graphs g
    JOIN graph_ops op ON op.graph_id = g.id
    JOIN graph_evidence v ON v.op_id = op.id
    JOIN graph_nodes w ON w.id = op.node_id
    JOIN graph_nodes n ON n.id = COALESCE(w.merged_into, w.id) AND n.graph_id = g.id
    JOIN captions c ON c.id = v.caption_id
    WHERE g.occurrence_id = ? AND g.state = 'current' AND n.deleted_at IS NULL
      AND n.merged_into IS NULL AND n.type NOT IN ('topic','entity')
    ORDER BY c.id LIMIT ${MAX_STROKES}`);
  const summaries = db.prepare(
    `SELECT substr(json_extract(summary, '$.text'), 1, 240) AS text
     FROM graphs WHERE occurrence_id = ? AND state = 'current' AND summary IS NOT NULL`,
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
    async index(scope) {
      const rows = scope === "connections" ? all.all() : [...live.all(), ...recent.all()];
      const decisions = Map.groupBy(
        scope === "connections"
          ? (decisionsOf.all() as Pick<NodeRow, "occurrence_id" | "title" | "status">[])
          : [],
        (row) => row.occurrence_id,
      );
      return (rows as EntryRow[]).map((row) => ({
        occurrence: row,
        decisions: (decisions.get(row.id) ?? [])
          .filter((d) => outcomeOf(d.status) === "agreed")
          .map((d) => d.title),
      }));
    },

    async pages({ kind, list, before }) {
      const rows = batch.all(
        kind ?? null,
        before?.startedAt ?? null,
        before?.id ?? null,
      ) as EntryRow[];
      const last = rows[PAGE_SIZE - 1];
      const next = rows.length > PAGE_SIZE ? { startedAt: last.listedAt, id: last.id } : null;
      const now = Date.now();
      const pages = [
        ...(before ? [] : (live.all() as EntryRow[])),
        ...rows.slice(0, PAGE_SIZE),
      ].map((row): SketchPage => {
        const occurrence = row;
        const stats = metadata.get(row.id, now) as Pick<
          SketchPage,
          "durationMs" | "captionCount" | "inSeries" | "pocs"
        >;
        const nodes = cardNodes.all(row.id) as Pick<
          NodeRow,
          "type" | "status" | "origin" | "title"
        >[];
        const items = nodes.filter((node) => node.type !== "topic" && node.type !== "entity");
        const preview = !list && occurrence.endedAt !== null;
        const decisions = preview
          ? items
              .filter((n) => n.type === "decision" && outcomeOf(n.status) === "agreed")
              .slice(0, 2)
              .map((n) => n.title.slice(0, 120))
          : [];
        const summary = preview
          ? ((summaries.get(row.id) as { text: string } | null)?.text ?? null)
          : null;
        const strokes: SketchStroke[] = [];
        let speakerCount = 0;
        if (preview && items.length && (decisions.length > 1 || !summary)) {
          const evidence = strokesOf.all(row.id) as (Pick<NodeRow, "topic" | "type" | "status"> & {
            speaker_id: string;
          })[];
          const speakers = speakersOf.all(row.id) as { speaker_id: string }[];
          speakerCount = speakers.length;
          const seats = new Map(speakers.map((speaker, index) => [speaker.speaker_id, index]));
          const topics = new Map<string | null, number>();
          for (const stroke of evidence) {
            if (!topics.has(stroke.topic)) topics.set(stroke.topic, topics.size);
            strokes.push([
              seats.get(stroke.speaker_id) ?? 0,
              topics.get(stroke.topic)!,
              stroke.type,
              outcomeOf(stroke.status),
            ]);
          }
        }
        return {
          occurrence,
          ...stats,
          speakerCount,
          hasGraph: nodes.length > 0,
          headline: headlineOf(items),
          itemCount: items.length,
          strokes,
          topics:
            preview && !strokes.length
              ? nodes
                  .filter((n) => n.type === "topic")
                  .slice(0, 3)
                  .map((n) => n.title.slice(0, 80))
              : [],
          decisions: strokes.length ? [] : decisions,
          summary: strokes.length ? null : summary,
        };
      });
      return { pages, next, total: (total.get(kind ?? null) as { n: number }).n };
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
