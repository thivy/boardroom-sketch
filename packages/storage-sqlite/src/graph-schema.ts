import {
  EDGE_FAMILIES,
  EDGE_RULES,
  EDGE_TYPES,
  NODE_STATUSES,
  NODE_TYPES,
  ORIGINS,
  PERSON_ROLE_NAMES,
  SYMMETRIC_EDGE_TYPES,
} from "@app/contracts";
import type { Migration } from "@app/storage-sqlite/database";

const list = (values: readonly string[]) => values.map((value) => `'${value}'`).join(", ");

// The CHECK constraints below are written from the contracts' vocabulary, so the database refuses
// exactly what the TypeScript types do. Changing the vocabulary needs a new migration step that
// rebuilds the table (SQLite cannot alter a CHECK); never edit a step that has shipped.
const statusByType = NODE_TYPES.map(
  (type) => `(type = '${type}' AND status IN (${list(NODE_STATUSES[type])}))`,
).join("\n      OR ");

const familyByType = EDGE_TYPES.map(
  (type) => `(type = '${type}' AND family = '${EDGE_RULES[type].family}')`,
).join("\n      OR ");

const OPS = [
  "create_node",
  "update_node",
  "set_status",
  "merge_nodes",
  "delete_node",
  "add_edge",
  "delete_edge",
  "link_person",
  "unlink_person",
  "add_evidence",
];

const OPS_WITH_PEOPLE = [...OPS, "confirm_node", "restore_node"];

const steps: string[] = [
  `
  CREATE TABLE graph_nodes (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN (${list(NODE_TYPES)})),
    status TEXT NOT NULL,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    topic_id TEXT REFERENCES graph_nodes(id) ON DELETE SET NULL,
    origin TEXT NOT NULL CHECK (origin IN (${list(ORIGINS)})),
    confidence REAL NOT NULL DEFAULT 1 CHECK (confidence >= 0 AND confidence <= 1),
    attrs TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(attrs)),
    merged_into TEXT REFERENCES graph_nodes(id) ON DELETE CASCADE,
    deleted_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (id, meeting_id),
    CHECK (id <> topic_id),
    CHECK (id <> merged_into),
    CHECK (
      ${statusByType}
    )
  );
  CREATE INDEX graph_nodes_by_meeting ON graph_nodes(meeting_id, created_at);
  CREATE INDEX graph_nodes_by_topic ON graph_nodes(topic_id);
  CREATE INDEX graph_nodes_merged ON graph_nodes(merged_into);

  CREATE TABLE graph_edges (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL,
    src_id TEXT NOT NULL,
    dst_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN (${list(EDGE_TYPES)})),
    family TEXT NOT NULL CHECK (family IN (${list(EDGE_FAMILIES)})),
    origin TEXT NOT NULL CHECK (origin IN (${list(ORIGINS)})),
    confidence REAL NOT NULL DEFAULT 1 CHECK (confidence >= 0 AND confidence <= 1),
    rationale TEXT,
    folded_into TEXT REFERENCES graph_edges(id) ON DELETE CASCADE,
    deleted_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (src_id, meeting_id) REFERENCES graph_nodes(id, meeting_id) ON DELETE CASCADE,
    FOREIGN KEY (dst_id, meeting_id) REFERENCES graph_nodes(id, meeting_id) ON DELETE CASCADE,
    CHECK (src_id <> dst_id),
    CHECK (
      ${familyByType}
    ),
    CHECK (type NOT IN (${list(SYMMETRIC_EDGE_TYPES)}) OR src_id < dst_id),
    CHECK (origin <> 'inferred' OR length(trim(COALESCE(rationale, ''))) > 0)
  );
  CREATE UNIQUE INDEX graph_edges_unique ON graph_edges(src_id, dst_id, type) WHERE deleted_at IS NULL;
  CREATE INDEX graph_edges_by_dst ON graph_edges(dst_id, type);
  CREATE INDEX graph_edges_by_meeting ON graph_edges(meeting_id);
  CREATE INDEX graph_edges_folded ON graph_edges(folded_into);

  CREATE TABLE graph_node_person (
    node_id TEXT NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    speaker_id TEXT NOT NULL REFERENCES speakers(id),
    role TEXT NOT NULL CHECK (role IN (${list(PERSON_ROLE_NAMES)})),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (node_id, speaker_id, role)
  );
  CREATE INDEX graph_node_person_by_speaker ON graph_node_person(speaker_id, role);

  CREATE TABLE graph_ops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN (${list(OPS)})),
    source TEXT NOT NULL CHECK (source IN (${list(ORIGINS)})),
    node_id TEXT REFERENCES graph_nodes(id) ON DELETE CASCADE,
    edge_id TEXT REFERENCES graph_edges(id) ON DELETE CASCADE,
    detail TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(detail)),
    rationale TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX graph_ops_by_node ON graph_ops(node_id, id);
  CREATE INDEX graph_ops_by_edge ON graph_ops(edge_id, id);

  CREATE TABLE graph_evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_id INTEGER NOT NULL REFERENCES graph_ops(id) ON DELETE CASCADE,
    caption_id INTEGER NOT NULL REFERENCES captions(id) ON DELETE CASCADE,
    quote TEXT NOT NULL CHECK (length(trim(quote)) > 0)
  );
  CREATE INDEX graph_evidence_by_op ON graph_evidence(op_id);
  CREATE INDEX graph_evidence_by_caption ON graph_evidence(caption_id);
  `,
  // Graphs belong to an occurrence and have versions. Each saved graph moves whole to the latest
  // occurrence it quotes, and every node, edge, op and quote keeps its id. Children are copied and
  // dropped before their parents, because dropping a table deletes its rows and that cascades.
  `
  CREATE TABLE graphs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('building', 'current', 'archived')),
    summary TEXT CHECK (summary IS NULL OR json_valid(summary)),
    created_at INTEGER NOT NULL,
    UNIQUE (occurrence_id, version)
  );
  CREATE UNIQUE INDEX graphs_current ON graphs(occurrence_id) WHERE state = 'current';

  DROP INDEX graph_nodes_by_meeting;
  DROP INDEX graph_nodes_by_topic;
  DROP INDEX graph_nodes_merged;
  DROP INDEX graph_edges_unique;
  DROP INDEX graph_edges_by_dst;
  DROP INDEX graph_edges_by_meeting;
  DROP INDEX graph_edges_folded;
  DROP INDEX graph_node_person_by_speaker;
  DROP INDEX graph_ops_by_node;
  DROP INDEX graph_ops_by_edge;
  DROP INDEX graph_evidence_by_op;
  DROP INDEX graph_evidence_by_caption;
  ALTER TABLE graph_nodes RENAME TO old_graph_nodes;
  ALTER TABLE graph_edges RENAME TO old_graph_edges;
  ALTER TABLE graph_node_person RENAME TO old_graph_node_person;
  ALTER TABLE graph_ops RENAME TO old_graph_ops;
  ALTER TABLE graph_evidence RENAME TO old_graph_evidence;

  CREATE TABLE graph_nodes (
    id TEXT PRIMARY KEY,
    graph_id INTEGER NOT NULL REFERENCES graphs(id) ON DELETE CASCADE,
    root_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN (${list(NODE_TYPES)})),
    status TEXT NOT NULL,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    topic_id TEXT REFERENCES graph_nodes(id) ON DELETE SET NULL,
    origin TEXT NOT NULL CHECK (origin IN (${list(ORIGINS)})),
    confidence REAL NOT NULL DEFAULT 1 CHECK (confidence >= 0 AND confidence <= 1),
    attrs TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(attrs)),
    merged_into TEXT REFERENCES graph_nodes(id) ON DELETE CASCADE,
    deleted_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (id, graph_id),
    CHECK (id <> topic_id),
    CHECK (id <> merged_into),
    CHECK (
      ${statusByType}
    )
  );
  CREATE INDEX graph_nodes_by_graph ON graph_nodes(graph_id, created_at);
  CREATE INDEX graph_nodes_by_root ON graph_nodes(root_id);
  CREATE INDEX graph_nodes_by_topic ON graph_nodes(topic_id);
  CREATE INDEX graph_nodes_merged ON graph_nodes(merged_into);

  CREATE TABLE graph_edges (
    id TEXT PRIMARY KEY,
    graph_id INTEGER NOT NULL,
    src_id TEXT NOT NULL,
    dst_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN (${list(EDGE_TYPES)})),
    family TEXT NOT NULL CHECK (family IN (${list(EDGE_FAMILIES)})),
    origin TEXT NOT NULL CHECK (origin IN (${list(ORIGINS)})),
    confidence REAL NOT NULL DEFAULT 1 CHECK (confidence >= 0 AND confidence <= 1),
    rationale TEXT,
    folded_into TEXT REFERENCES graph_edges(id) ON DELETE CASCADE,
    deleted_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (src_id, graph_id) REFERENCES graph_nodes(id, graph_id) ON DELETE CASCADE,
    FOREIGN KEY (dst_id, graph_id) REFERENCES graph_nodes(id, graph_id) ON DELETE CASCADE,
    CHECK (src_id <> dst_id),
    CHECK (
      ${familyByType}
    ),
    CHECK (type NOT IN (${list(SYMMETRIC_EDGE_TYPES)}) OR src_id < dst_id),
    CHECK (origin <> 'inferred' OR length(trim(COALESCE(rationale, ''))) > 0)
  );
  CREATE UNIQUE INDEX graph_edges_unique ON graph_edges(src_id, dst_id, type) WHERE deleted_at IS NULL;
  CREATE INDEX graph_edges_by_dst ON graph_edges(dst_id, type);
  CREATE INDEX graph_edges_by_graph ON graph_edges(graph_id);
  CREATE INDEX graph_edges_folded ON graph_edges(folded_into);

  CREATE TABLE graph_node_person (
    node_id TEXT NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    speaker_id TEXT NOT NULL REFERENCES speakers(id),
    role TEXT NOT NULL CHECK (role IN (${list(PERSON_ROLE_NAMES)})),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (node_id, speaker_id, role)
  );
  CREATE INDEX graph_node_person_by_speaker ON graph_node_person(speaker_id, role);

  CREATE TABLE graph_ops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    graph_id INTEGER NOT NULL REFERENCES graphs(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN (${list(OPS_WITH_PEOPLE)})),
    source TEXT NOT NULL CHECK (source IN (${list(ORIGINS)})),
    node_id TEXT REFERENCES graph_nodes(id) ON DELETE CASCADE,
    edge_id TEXT REFERENCES graph_edges(id) ON DELETE CASCADE,
    detail TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(detail)),
    rationale TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX graph_ops_by_graph ON graph_ops(graph_id, id);
  CREATE INDEX graph_ops_by_node ON graph_ops(node_id, id);
  CREATE INDEX graph_ops_by_edge ON graph_ops(edge_id, id);

  CREATE TABLE graph_evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_id INTEGER NOT NULL REFERENCES graph_ops(id) ON DELETE CASCADE,
    caption_id INTEGER NOT NULL REFERENCES captions(id) ON DELETE CASCADE,
    quote TEXT NOT NULL CHECK (length(trim(quote)) > 0)
  );
  CREATE INDEX graph_evidence_by_op ON graph_evidence(op_id);
  CREATE INDEX graph_evidence_by_caption ON graph_evidence(caption_id);

  INSERT INTO graphs (occurrence_id, version, state, created_at)
  SELECT COALESCE(
      (SELECT s.occurrence_id
       FROM old_graph_evidence v
       JOIN old_graph_ops o ON o.id = v.op_id
       JOIN captions c ON c.id = v.caption_id
       JOIN sessions s ON s.id = c.session_id
       WHERE o.meeting_id = n.meeting_id ORDER BY s.started_at DESC LIMIT 1),
      (SELECT s.occurrence_id FROM sessions s
       WHERE s.meeting_id = n.meeting_id ORDER BY s.started_at DESC LIMIT 1)),
    1, 'current', MIN(n.created_at)
  FROM old_graph_nodes n GROUP BY n.meeting_id;
  CREATE TABLE graph_of_meeting AS
    SELECT o.meeting_id, g.id AS graph_id FROM graphs g JOIN occurrences o ON o.id = g.occurrence_id;

  INSERT INTO graph_nodes
    (id, graph_id, root_id, type, status, title, topic_id, origin, confidence, attrs, merged_into, deleted_at, created_at, updated_at)
  SELECT n.id, m.graph_id, n.id, n.type, n.status, n.title, n.topic_id, n.origin, n.confidence, n.attrs,
    n.merged_into, n.deleted_at, n.created_at, n.updated_at
  FROM old_graph_nodes n JOIN graph_of_meeting m ON m.meeting_id = n.meeting_id ORDER BY n.rowid;
  INSERT INTO graph_edges
    (id, graph_id, src_id, dst_id, type, family, origin, confidence, rationale, folded_into, deleted_at, created_at)
  SELECT e.id, m.graph_id, e.src_id, e.dst_id, e.type, e.family, e.origin, e.confidence, e.rationale,
    e.folded_into, e.deleted_at, e.created_at
  FROM old_graph_edges e JOIN graph_of_meeting m ON m.meeting_id = e.meeting_id ORDER BY e.rowid;
  INSERT INTO graph_node_person SELECT * FROM old_graph_node_person;
  INSERT INTO graph_ops (id, graph_id, kind, source, node_id, edge_id, detail, rationale, created_at)
  SELECT o.id, m.graph_id, o.kind, o.source, o.node_id, o.edge_id, o.detail, o.rationale, o.created_at
  FROM old_graph_ops o JOIN graph_of_meeting m ON m.meeting_id = o.meeting_id ORDER BY o.id;
  INSERT INTO graph_evidence (id, op_id, caption_id, quote)
  SELECT v.id, v.op_id, v.caption_id, v.quote FROM old_graph_evidence v
  JOIN graph_ops o ON o.id = v.op_id ORDER BY v.id;

  DROP TABLE old_graph_evidence;
  DROP TABLE old_graph_ops;
  DROP TABLE old_graph_node_person;
  DROP TABLE old_graph_edges;
  DROP TABLE old_graph_nodes;
  DROP TABLE graph_of_meeting;
  `,
];

/** Needs the transcripts tables (meetings, speakers, captions), which `graphSqlite` migrates first. */
export const graphMigration: Migration = { module: "graph", steps };
