import type { AgentBoard, Assignment, BoardInput } from "@app/contracts";
import type { Database } from "bun:sqlite";
import { migrate, type Migration } from "@app/storage-sqlite/database";
import { prepareGraph } from "@app/storage-sqlite/graph";
import { inTransaction } from "@app/storage-sqlite/graph-statements";

const LEASE_MS = 5 * 60_000;

const migration: Migration = {
  module: "agent-board",
  steps: [
    `
    CREATE TABLE agent_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      graph_id INTEGER NOT NULL REFERENCES graphs(id) ON DELETE CASCADE,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      account TEXT NOT NULL,
      role TEXT NOT NULL,
      card TEXT NOT NULL,
      revision TEXT NOT NULL,
      item TEXT NOT NULL,
      parent INTEGER,
      title TEXT NOT NULL,
      evidence TEXT NOT NULL,
      payload TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      started INTEGER,
      finished INTEGER,
      model TEXT,
      result TEXT,
      error TEXT,
      accepted INTEGER NOT NULL DEFAULT 0,
      rejected TEXT NOT NULL DEFAULT '[]',
      UNIQUE (graph_id, session_id, card, revision, item, role)
    );
    CREATE INDEX assignments_queue ON agent_assignments(state, id);
    CREATE INDEX assignments_session ON agent_assignments(session_id);
    CREATE INDEX assignments_item ON agent_assignments(graph_id,item);
  `,
  ],
};

type Row = Omit<Assignment, "evidence" | "rejected" | "parent" | "model" | "result" | "error"> & {
  evidence: string;
  rejected: string;
  parent: number | null;
  model: string | null;
  result: string | null;
  error: string | null;
};

function assignment({ evidence, rejected, parent, model, result, error, ...row }: Row): Assignment {
  return {
    ...row,
    evidence: JSON.parse(evidence),
    rejected: JSON.parse(rejected),
    ...(parent !== null && { parent }),
    ...(model !== null && { model }),
    ...(result !== null && { result }),
    ...(error !== null && { error }),
  };
}

export function agentBoardSqlite(db: Database): AgentBoard {
  const { apply, statements } = prepareGraph(db);
  migrate(db, migration);

  // Derive the occurrence from the graph so joining recordings also moves their board.
  const columns = `id, graph_id AS graphId, session_id AS sessionId,
    (SELECT occurrence_id FROM graphs WHERE id = agent_assignments.graph_id) AS occurrenceId,
    account, role, card, revision, item, parent, title, evidence, payload,
    state, attempts, started, finished, model, result, error, accepted, rejected`;
  const insert = db.prepare<Row, (string | number | null)[]>(`
    INSERT INTO agent_assignments
      (graph_id, session_id, account, role, card, revision, item, parent, title, evidence, payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (graph_id, session_id, card, revision, item, role) DO NOTHING
    RETURNING ${columns}`);
  const list = db.prepare<Row, [number]>(`
    SELECT ${columns} FROM agent_assignments WHERE graph_id = ? ORDER BY id`);
  const byItem = db.prepare<Row, [number, string]>(`
    SELECT ${columns} FROM agent_assignments WHERE graph_id = ? AND item = ? ORDER BY id`);
  const calls = db.prepare<{ total: number }, [number, number]>(`
    SELECT COALESCE(SUM(attempts),0) AS total FROM agent_assignments
    WHERE graph_id = ? AND session_id = ? AND role <> 'topic'`);
  const pending = db.prepare<Row, []>(`
    SELECT ${columns} FROM agent_assignments WHERE state = 'queued' ORDER BY id`);
  const reclaim = db.prepare(`
    UPDATE agent_assignments SET state = 'queued', started = NULL
    WHERE state = 'running' AND started <= ?`);
  const claim = db.prepare<Row, [number, number]>(`
    UPDATE agent_assignments
    SET state = 'running', attempts = attempts + 1, started = ?, error = NULL
    WHERE id = ? AND state = 'queued' RETURNING ${columns}`);
  const lease = "id = ? AND attempts = ? AND state = 'running'";
  const fail = db.prepare(`
    UPDATE agent_assignments SET state = ?, error = ?, finished = ?,
      started = CASE WHEN ? IS NULL THEN NULL ELSE started END WHERE ${lease}`);
  const retry = db.prepare(`
    UPDATE agent_assignments SET state = 'queued', started = NULL, finished = NULL, error = NULL
    WHERE id = ? AND state = 'failed'`);
  const supersede = db.prepare(`
    UPDATE agent_assignments SET state = 'superseded', finished = ? WHERE ${lease}`);
  const finish = db.prepare(`
    UPDATE agent_assignments SET state = 'completed', finished = ?, result = ?, model = ?
    WHERE ${lease}`);
  const counts = db.prepare("UPDATE agent_assignments SET accepted = ?, rejected = ? WHERE id = ?");

  function enqueue(inputs: BoardInput[]) {
    const added: Assignment[] = [];
    for (const input of inputs) {
      const row = insert.get(
        input.graphId,
        input.sessionId,
        input.account,
        input.role,
        input.card,
        input.revision,
        input.item,
        input.parent ?? null,
        input.title,
        JSON.stringify(input.evidence),
        input.payload,
      );
      if (row) added.push(assignment(row));
    }
    return added;
  }

  return {
    enqueue: (inputs) => inTransaction(db, () => enqueue(inputs)),
    list: (graphId, item) =>
      (item === undefined ? list.all(graphId) : byItem.all(graphId, item)).map(assignment),
    calls: (graphId, sessionId) => calls.get(graphId, sessionId)!.total,
    pending() {
      return inTransaction(db, () => {
        reclaim.run(Date.now() - LEASE_MS);
        return pending.all().map(assignment);
      });
    },
    claim(id) {
      const row = claim.get(Date.now(), id);
      return row ? assignment(row) : undefined;
    },
    fail(job, error, retry) {
      const finished = retry ? null : Date.now();
      fail.run(retry ? "queued" : "failed", error, finished, finished, job.id, job.attempts);
    },
    retry: (id) => retry.run(id).changes > 0,
    supersede(job) {
      supersede.run(Date.now(), job.id, job.attempts);
    },
    complete(job, output, commands, children) {
      return inTransaction(db, () => {
        const saved = finish.run(
          Date.now(),
          output.result ?? null,
          output.model ?? null,
          job.id,
          job.attempts,
        );
        if (!saved.changes) return undefined;
        const results = apply(commands);
        if (output.summary)
          statements.setVersionSummary.run(
            JSON.stringify({ text: output.summary, at: Date.now() }),
            job.graphId,
          );
        const rejected = [...output.rejected];
        let accepted = 0;
        for (const result of results) {
          if (result.ok) accepted++;
          else rejected.push(result.message);
        }
        counts.run(accepted, JSON.stringify(rejected), job.id);
        enqueue(children(results));
        return results;
      });
    },
  };
}
