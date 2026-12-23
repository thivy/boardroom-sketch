import type { Database } from "bun:sqlite";

/** Every statement the graph store runs, prepared once. */
export function prepareGraphStatements(db: Database) {
  const selectNode = db.prepare("SELECT * FROM graph_nodes WHERE id = ?");
  const graphExists = db.prepare("SELECT 1 FROM graphs WHERE id = ?");
  const insertNode = db.prepare(`
    INSERT INTO graph_nodes
      (id, graph_id, root_id, type, status, title, topic_id, origin, confidence, attrs, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const touchNode = db.prepare("UPDATE graph_nodes SET updated_at = ? WHERE id = ?");
  const setNodeOrigin = db.prepare("UPDATE graph_nodes SET origin = ? WHERE id = ?");
  const updateNodeFields = db.prepare(
    "UPDATE graph_nodes SET title = ?, confidence = ?, topic_id = ?, attrs = ?, updated_at = ? WHERE id = ?",
  );
  const updateStatus = db.prepare("UPDATE graph_nodes SET status = ?, updated_at = ? WHERE id = ?");
  const softDeleteNode = db.prepare(
    "UPDATE graph_nodes SET deleted_at = ?, updated_at = ? WHERE id = ?",
  );
  const liveNodes = db.prepare(`
    SELECT * FROM graph_nodes
    WHERE graph_id = ? AND merged_into IS NULL AND deleted_at IS NULL
    ORDER BY created_at, rowid`);
  const childrenOf = db.prepare("SELECT id FROM graph_nodes WHERE topic_id = ?");
  const ungroupChildren = db.prepare("UPDATE graph_nodes SET topic_id = NULL WHERE topic_id = ?");
  const moveChildren = db.prepare("UPDATE graph_nodes SET topic_id = ? WHERE topic_id = ?");
  const setMergedInto = db.prepare(
    "UPDATE graph_nodes SET merged_into = ?, updated_at = ? WHERE id = ?",
  );
  const repointMerged = db.prepare("UPDATE graph_nodes SET merged_into = ? WHERE merged_into = ?");

  const speakerName = db.prepare("SELECT name FROM speakers WHERE id = ?");
  const peopleOf = db.prepare(`
    SELECT np.speaker_id, sp.name AS speaker, np.role
    FROM graph_node_person np JOIN speakers sp ON sp.id = np.speaker_id
    WHERE np.node_id = ? ORDER BY np.created_at, np.role, np.speaker_id`);
  const peopleOfGraph = db.prepare(`
    SELECT np.node_id, np.speaker_id, sp.name AS speaker, np.role
    FROM graph_node_person np
    JOIN speakers sp ON sp.id = np.speaker_id
    JOIN graph_nodes n ON n.id = np.node_id
    WHERE n.graph_id = ? ORDER BY np.created_at, np.role, np.speaker_id`);
  const insertPerson = db.prepare(
    "INSERT OR IGNORE INTO graph_node_person (node_id, speaker_id, role, created_at) VALUES (?, ?, ?, ?)",
  );
  const deletePerson = db.prepare(
    "DELETE FROM graph_node_person WHERE node_id = ? AND speaker_id = ? AND role = ?",
  );
  const hasRole = db.prepare("SELECT 1 FROM graph_node_person WHERE node_id = ? AND role = ?");
  const roleCount = db.prepare(
    "SELECT COUNT(*) AS n FROM graph_node_person WHERE node_id = ? AND role = ?",
  );
  const isParticipant = db.prepare(`
    SELECT 1 FROM captions c JOIN sessions s ON s.id = c.session_id
    WHERE s.occurrence_id = (SELECT occurrence_id FROM graphs WHERE id = ?) AND c.speaker_id = ? LIMIT 1`);

  const selectEdge = db.prepare("SELECT * FROM graph_edges WHERE id = ?");
  const insertEdge = db.prepare(`
    INSERT INTO graph_edges
      (id, graph_id, src_id, dst_id, type, family, origin, confidence, rationale, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const findLiveEdge = db.prepare(
    "SELECT * FROM graph_edges WHERE src_id = ? AND dst_id = ? AND type = ? AND deleted_at IS NULL AND id <> ?",
  );
  const liveEdgesTouching = db.prepare(
    "SELECT * FROM graph_edges WHERE deleted_at IS NULL AND (src_id = ? OR dst_id = ?)",
  );
  const moveEdge = db.prepare("UPDATE graph_edges SET src_id = ?, dst_id = ? WHERE id = ?");
  const softDeleteEdge = db.prepare("UPDATE graph_edges SET deleted_at = ? WHERE id = ?");
  const foldEdge = db.prepare(
    "UPDATE graph_edges SET deleted_at = ?, folded_into = ? WHERE id = ?",
  );
  const repointFolded = db.prepare("UPDATE graph_edges SET folded_into = ? WHERE folded_into = ?");
  const setEdgeOrigin = db.prepare("UPDATE graph_edges SET origin = ? WHERE id = ?");
  const graphEdges = db.prepare(`
    SELECT e.* FROM graph_edges e
    JOIN graph_nodes s ON s.id = e.src_id AND s.merged_into IS NULL AND s.deleted_at IS NULL
    JOIN graph_nodes d ON d.id = e.dst_id AND d.merged_into IS NULL AND d.deleted_at IS NULL
    WHERE e.graph_id = ? AND e.deleted_at IS NULL
    ORDER BY e.created_at, e.rowid`);
  const edgesWithLiveOther = db.prepare(`
    SELECT e.* FROM graph_edges e
    JOIN graph_nodes o
      ON o.id = CASE WHEN e.src_id = ? THEN e.dst_id ELSE e.src_id END
     AND o.merged_into IS NULL AND o.deleted_at IS NULL
    WHERE e.deleted_at IS NULL AND (e.src_id = ? OR e.dst_id = ?)
    ORDER BY e.created_at, e.rowid`);

  const insertOp = db.prepare(`
    INSERT INTO graph_ops (graph_id, kind, source, node_id, edge_id, detail, rationale, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`);
  const insertEvidence = db.prepare(
    "INSERT INTO graph_evidence (op_id, caption_id, quote) VALUES (?, ?, ?)",
  );
  const findCaption = db.prepare(`
    SELECT c.id FROM captions c JOIN sessions s ON s.id = c.session_id
    WHERE c.session_id = ? AND c.source_id = ?
      AND s.occurrence_id = (SELECT occurrence_id FROM graphs WHERE id = ?)`);
  const OP_COLUMNS = "id, graph_id, kind, source, node_id, edge_id, detail, rationale, created_at";
  const opsOfNode = db.prepare(`
    SELECT ${OP_COLUMNS} FROM graph_ops
    WHERE node_id = ? OR node_id IN (SELECT id FROM graph_nodes WHERE merged_into = ?)
    ORDER BY id`);
  const opsOfEdge = db.prepare(`
    SELECT ${OP_COLUMNS} FROM graph_ops
    WHERE edge_id = ? OR edge_id IN (SELECT id FROM graph_edges WHERE folded_into = ?)
    ORDER BY id`);
  const opById = db.prepare(`SELECT ${OP_COLUMNS} FROM graph_ops WHERE id = ?`);
  const opsUpTo = db.prepare(
    `SELECT ${OP_COLUMNS} FROM graph_ops WHERE graph_id = ? AND id <= ? ORDER BY id`,
  );
  const lastOpAt = db.prepare(
    "SELECT COALESCE(MAX(id), 0) AS id FROM graph_ops WHERE graph_id = ? AND created_at <= ?",
  );
  const evidenceOfOp = db.prepare(`
    SELECT v.quote, c.session_id, c.source_id, c.speaker_id, sp.name AS speaker, c.updated_at
    FROM graph_evidence v
    JOIN captions c ON c.id = v.caption_id
    JOIN speakers sp ON sp.id = c.speaker_id
    WHERE v.op_id = ? ORDER BY v.id`);
  const reviveNode = db.prepare("UPDATE graph_nodes SET deleted_at = NULL WHERE id = ?");
  const reviveEdge = db.prepare(
    "UPDATE graph_edges SET deleted_at = NULL WHERE id = ? AND folded_into IS NULL",
  );
  const setTopic = db.prepare("UPDATE graph_nodes SET topic_id = ? WHERE id = ?");
  const clearPeople = db.prepare("DELETE FROM graph_node_person WHERE node_id = ?");
  const quotesOf = db.prepare(`
    SELECT n.id AS node_id, c.session_id, c.source_id, c.speaker_id, p.name AS speaker, c.started_at,
      v.quote, MIN(v.id) AS first
    FROM graph_evidence v
    JOIN graph_ops o ON o.id = v.op_id
    JOIN graph_nodes written ON written.id = o.node_id
    JOIN graph_nodes n ON n.id = COALESCE(written.merged_into, written.id) AND n.deleted_at IS NULL
    JOIN captions c ON c.id = v.caption_id
    JOIN speakers p ON p.id = c.speaker_id
    WHERE o.graph_id = ?
    GROUP BY n.id, c.id ORDER BY c.session_id, c.id, n.created_at, n.rowid`);
  // A change with no words of its own (a person's, or one the app worked out) goes with the last line.
  const momentsOf = db.prepare(`
    SELECT n.id AS node_id,
      COALESCE(json_extract(o.detail, '$.to.status'), json_extract(o.detail, '$.to'), json_extract(o.detail, '$.status')) AS status,
      COALESCE(
        (SELECT MIN(c.started_at) FROM graph_evidence v JOIN captions c ON c.id = v.caption_id WHERE v.op_id = o.id),
        (SELECT MAX(c.started_at) FROM captions c JOIN sessions s ON s.id = c.session_id
         JOIN graphs g ON g.occurrence_id = s.occurrence_id WHERE g.id = o.graph_id),
        o.created_at) AS at
    FROM graph_ops o JOIN graph_nodes n ON n.id = o.node_id
    WHERE o.graph_id = ? AND o.kind IN ('create_node', 'set_status', 'restore_node')
      AND n.deleted_at IS NULL AND n.merged_into IS NULL
    ORDER BY o.id`);
  const evidenceOfNode = db.prepare(`
    SELECT v.caption_id, v.quote, MIN(v.id) AS first
    FROM graph_evidence v JOIN graph_ops o ON o.id = v.op_id
    WHERE o.node_id = ? OR o.node_id IN (SELECT id FROM graph_nodes WHERE merged_into = ?)
    GROUP BY v.caption_id, v.quote ORDER BY first`);
  const evidenceOfEdge = db.prepare(`
    SELECT v.caption_id, v.quote FROM graph_evidence v JOIN graph_ops o ON o.id = v.op_id
    WHERE o.edge_id = ? ORDER BY v.id`);
  const nodesToCarry = db.prepare(`
    SELECT n.* FROM graph_nodes n
    WHERE n.graph_id = ? AND n.merged_into IS NULL AND n.deleted_at IS NULL
      AND (n.origin = 'human'
        OR n.root_id IN (SELECT value FROM json_each(?))
        OR EXISTS (SELECT 1 FROM graph_ops o WHERE o.node_id = n.id AND o.source = 'human'))
    ORDER BY n.created_at, n.rowid`);
  const nodesRemovedByPeople = db.prepare(`
    SELECT n.* FROM graph_nodes n
    WHERE n.graph_id = ? AND n.merged_into IS NULL AND n.deleted_at IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM graph_ops o
        WHERE o.node_id = n.id AND o.kind = 'delete_node' AND o.source = 'human')
    ORDER BY n.created_at, n.rowid`);
  const linesOfNode = db.prepare(`
    SELECT DISTINCT c.session_id, c.source_id
    FROM graph_evidence v JOIN graph_ops o ON o.id = v.op_id JOIN captions c ON c.id = v.caption_id
    WHERE o.node_id = ?`);

  const VERSION_COLUMNS = `g.id, g.occurrence_id, g.version, g.state, g.summary, g.created_at,
    (SELECT COUNT(*) FROM graph_nodes n
     WHERE n.graph_id = g.id AND n.merged_into IS NULL AND n.deleted_at IS NULL) AS nodes`;
  const versionById = db.prepare(`SELECT ${VERSION_COLUMNS} FROM graphs g WHERE g.id = ?`);
  const versionsOf = db.prepare(
    `SELECT ${VERSION_COLUMNS} FROM graphs g WHERE g.occurrence_id = ? ORDER BY g.version DESC`,
  );
  const currentVersion = db.prepare(
    `SELECT ${VERSION_COLUMNS} FROM graphs g WHERE g.occurrence_id = ? AND g.state = 'current'`,
  );
  const insertVersion = db.prepare(`
    INSERT INTO graphs (occurrence_id, version, state, created_at)
    VALUES (?1, (SELECT COALESCE(MAX(version), 0) + 1 FROM graphs WHERE occurrence_id = ?1), ?2, ?3)
    RETURNING id`);
  const setVersionState = db.prepare("UPDATE graphs SET state = ? WHERE id = ?");
  const deleteVersion = db.prepare("DELETE FROM graphs WHERE id = ? AND state <> 'current'");
  const setVersionSummary = db.prepare("UPDATE graphs SET summary = ? WHERE id = ?");

  return {
    selectNode,
    graphExists,
    insertNode,
    touchNode,
    setNodeOrigin,
    updateNodeFields,
    updateStatus,
    softDeleteNode,
    liveNodes,
    childrenOf,
    ungroupChildren,
    moveChildren,
    setMergedInto,
    repointMerged,
    speakerName,
    peopleOf,
    peopleOfGraph,
    insertPerson,
    deletePerson,
    hasRole,
    roleCount,
    isParticipant,
    selectEdge,
    insertEdge,
    findLiveEdge,
    liveEdgesTouching,
    moveEdge,
    softDeleteEdge,
    foldEdge,
    repointFolded,
    setEdgeOrigin,
    graphEdges,
    edgesWithLiveOther,
    insertOp,
    insertEvidence,
    findCaption,
    opsOfNode,
    opsOfEdge,
    opById,
    opsUpTo,
    lastOpAt,
    evidenceOfOp,
    reviveNode,
    reviveEdge,
    setTopic,
    clearPeople,
    quotesOf,
    momentsOf,
    evidenceOfNode,
    evidenceOfEdge,
    nodesToCarry,
    nodesRemovedByPeople,
    linesOfNode,
    versionById,
    versionsOf,
    currentVersion,
    insertVersion,
    setVersionState,
    deleteVersion,
    setVersionSummary,
  };
}

export type GraphStatements = ReturnType<typeof prepareGraphStatements>;

/** Runs `work` in one transaction. */
export function inTransaction<T>(db: Database, work: () => T): T {
  db.exec("BEGIN");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
