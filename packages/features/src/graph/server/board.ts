import { RetryTriageWithChat } from "@app/agents";
import {
  accountKey,
  captionKey,
  AccountError,
  ModelUnavailableError,
  type AccountRef,
  type ActiveAccount,
  type Assignment,
  type BoardInput,
  type BoardRole,
  type BoardSnapshot,
  type BoardActivity,
  type Turn,
} from "@app/contracts";
import { accountProblem } from "@app/features/shared/server/account-problem";
import {
  errorMessage,
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";
import {
  child,
  perform,
  type BoardAgents,
  type BoardStores,
  type Work,
} from "@app/features/graph/server/board-work";

type Options = BoardStores & {
  active: ActiveAccount;
  agentsFor: (account: AccountRef, occurrenceId: number, live: boolean) => BoardAgents;
  enabled: () => boolean;
  changed: (occurrenceId: number, graphId: number) => void;
  concurrency?: number;
};
type Scope = Pick<BoardInput, "graphId" | "occurrenceId" | "sessionId" | "account">;
const busy = (job: Assignment) => job.state === "running" || job.state === "queued";
const maxCalls = 400;

export function createAgentBoard(options: Options) {
  const { board, graph, active, enabled, agentsFor, concurrency = 4 } = options;
  if (!Number.isSafeInteger(concurrency) || concurrency < 1)
    throw new Error("Expected a positive worker count");
  const running = new Map<number, Assignment>();
  const wake = new Set<number>();
  const waiters = new Set<() => void>();
  const builds = new Map<
    number,
    { signal: AbortSignal; agents: Pick<BoardAgents, "extract" | "connect" | "wrapUp"> }
  >();
  let recovery: ReturnType<typeof setTimeout> | undefined;
  let commits = Promise.resolve();

  async function identity(key?: string) {
    const who = await active.require();
    if (key !== undefined && accountKey(who) !== key)
      throw new AccountError(
        "changed",
        "The Copilot account changed. Switch back before retrying.",
      );
    return who;
  }

  async function run(job: Assignment) {
    let release: (() => void) | undefined;
    const { graphId, occurrenceId, sessionId, role } = job;
    const work: Work = JSON.parse(job.payload);
    const build = builds.get(graphId);
    const signal = build?.signal ?? AbortSignal.timeout(role === "triage" ? 12_000 : 210_000);
    const check = async () => {
      signal.throwIfAborted();
      const versions = await graph.listGraphs(occurrenceId);
      if (
        !versions.some(
          (v) => v.id === graphId && (v.state === "current" || (build && v.state === "building")),
        )
      ) {
        board.supersede(job);
        return false;
      }
      if (!work.saved && !enabled()) throw new Error("Live analysis is off.");
      return true;
    };
    try {
      if (!(await check())) return;
      const who = await identity(job.account);
      if (!work.saved && role !== "topic" && board.calls(graphId, sessionId) > maxCalls)
        throw new Error(`Reached the limit of ${maxCalls} model calls for this recording`);
      const bound = agentsFor(who, occurrenceId, !work.saved);
      const agents = build ? { ...bound, ...build.agents } : bound;
      if (
        await perform(options, job, agents, signal, async () => {
          await identity(job.account);
          // Only the final re-read, validation and commit must see preceding workers' writes.
          const previous = commits;
          commits = new Promise<void>((resolve) => {
            release = resolve;
          });
          await previous;
          return check();
        })
      )
        wake.add(sessionId);
      if (
        !work.saved &&
        board.list(graphId, job.item).some((j) => j.id === job.id && j.accepted > 0)
      )
        options.changed(occurrenceId, graphId);
    } catch (error) {
      const message = errorMessage(error, "Agent failed");
      // Reclaim through the board so chat fallback gets its own budget and identity checks.
      if (error instanceof RetryTriageWithChat && job.attempts === 1 && enabled()) {
        board.fail(job, message, true);
        return;
      }
      const retry =
        job.attempts < 2 &&
        role !== "triage" &&
        !signal.aborted &&
        !(error instanceof AccountError || error instanceof ModelUnavailableError) &&
        (work.saved || enabled()) &&
        !message.startsWith("Reached the limit");
      if (build?.signal.aborted) board.supersede(job);
      else board.fail(job, message, retry);
      if (role === "triage" && enabled() && !(error instanceof AccountError))
        board.enqueue([child(job, "extract", work)]);
      await options.log.record(occurrenceId, "error", {
        graphId,
        step: role,
        message,
        attempt: job.attempts,
      });
    } finally {
      release?.();
    }
  }

  function pump() {
    clearTimeout(recovery);
    const queued = board.pending();
    const counts = Map.groupBy(running.values(), (j) => j.role);
    let triages = counts.get("triage")?.length ?? 0;
    let workers = running.size - triages;
    // Prefer finishing a discovered topic over starting another turn.
    const priority = (j: Assignment) => (j.role === "theme" ? 2 : j.role === "topic" ? 1 : 0);
    for (const entry of queued.sort((a, b) => priority(a) - priority(b))) {
      const triage = entry.role === "triage";
      if (triage ? triages >= 2 : workers >= concurrency) continue;
      const job = board.claim(entry.id);
      if (!job) continue;
      if (triage) triages++;
      else workers++;
      running.set(job.id, job);
      void run(job)
        .catch((error) => console.error("Agent board execution failed", error))
        .finally(() => {
          running.delete(job.id);
          pump();
        });
    }
    for (const notify of waiters) notify();
    recovery = setTimeout(pump, 30_000);
    recovery.unref?.();
  }

  function submit(scope: Scope, role: BoardRole, work: Work) {
    const item =
      work.turns.length === 1 ? work.turns[0].id : `${work.turns[0].id}–${work.turns.at(-1)!.id}`;
    const card = role === "theme" || role === "triage" ? `turns:${scope.sessionId}` : item;
    const evidence = work.turns.flatMap((t) => t.lines.map((l) => `${t.speaker}: ${l.text}`));
    const [job] = board.enqueue([
      {
        ...scope,
        role,
        card,
        revision: "1",
        item,
        evidence,
        title: evidence[0]?.slice(0, 95) ?? role,
        payload: JSON.stringify(work),
      },
    ]);
    const existing =
      job ??
      board
        .list(scope.graphId)
        .find(
          (j) =>
            j.item === item &&
            j.role === role &&
            j.card === card &&
            j.sessionId === scope.sessionId,
        );
    if (!existing) throw new Error("Could not queue assignment");
    pump();
    return existing.id;
  }

  function wait(scope: Scope, id?: number, item?: string) {
    return new Promise<Assignment[]>((resolve) => {
      const notify = () => {
        const items = board
          .list(scope.graphId, item)
          .filter(
            (j) =>
              j.sessionId === scope.sessionId &&
              (id === undefined || j.id === id) &&
              (item === undefined || j.item === item),
          );
        if (items.some((j) => busy(j) || running.has(j.id))) return;
        waiters.delete(notify);
        resolve(items);
      };
      waiters.add(notify);
      notify();
    });
  }

  async function step(
    scope: Scope,
    role: "extract" | "connect" | "wrap_up",
    turns: Turn[],
    saved = false,
  ) {
    const id = submit(scope, role, { turns, before: [], touches: [], saved });
    const [entry] = await wait(scope, id);
    if (entry?.state !== "completed")
      throw new Error(entry?.error ?? "Agent assignment superseded");
    return { accepted: entry.accepted, rejected: entry.rejected.length };
  }

  async function handle(request: Request, building: (id: number) => number | undefined) {
    const occurrence = idParam(request, "occurrence");
    if (!occurrence) return json({ error: "Missing occurrence" }, 400);
    const versions = await graph.listGraphs(occurrence);
    const graphId = building(occurrence) ?? versions.find((v) => v.state === "current")?.id ?? 0;
    const entries = graphId ? board.list(graphId) : [];
    if (request.method === "POST") {
      const rejected = rejectNonJson(request);
      if (rejected) return rejected;
      const { id } = await readJson<{ id: number }>(request);
      const job = entries.find((j) => j.id === id && j.state === "failed");
      if (!job) return json({ error: "No failed assignment in this version." }, 409);
      const work: Work = JSON.parse(job.payload);
      if (!work.saved && !enabled())
        return json({ error: "Enable live analysis before retrying." }, 409);
      try {
        await identity(job.account);
      } catch (error) {
        return (
          accountProblem(error) ?? json({ error: errorMessage(error, "Account unavailable") }, 502)
        );
      }
      if (!board.retry(job.id)) return json({ error: "This assignment has already changed." }, 409);
      pump();
      return json({ ok: true }, 202);
    }
    if (queryParam(request, "view") === "activity") {
      const active: BoardActivity["active"] = {};
      let accepted = 0;
      for (const entry of entries) {
        if (entry.state === "running") active[entry.role] = (active[entry.role] ?? 0) + 1;
        accepted += entry.accepted;
      }
      return json({
        graphId,
        active,
        pending: entries.some(busy),
        accepted,
      } satisfies BoardActivity);
    }
    return json({
      graphId,
      now: Date.now(),
      entries: entries.map(({ account: _account, payload, ...entry }) => {
        const work: Work = JSON.parse(payload);
        return {
          ...entry,
          lines: work.turns?.flatMap((t) => t.lines.map((l) => captionKey(t.sessionId, l.id))),
        };
      }),
    } satisfies BoardSnapshot);
  }

  return {
    handle,
    resume: pump,
    stop: () => clearTimeout(recovery),
    account: async () => accountKey(await identity()),
    async live(scope: Scope, turn: Turn, before: Turn[]) {
      const backlog = board
        .list(scope.graphId)
        .filter((j) => j.role === "triage" && busy(j)).length;
      submit(scope, backlog >= 8 ? "extract" : "triage", { turns: [turn], before, touches: [] });
      return wait(scope, undefined, turn.id);
    },
    wait,
    step,
    wakeConnect: (sessionId: number) => wake.delete(sessionId),
    build(
      scope: Scope,
      agents: Pick<BoardAgents, "extract" | "connect" | "wrapUp">,
      signal: AbortSignal,
    ) {
      builds.set(scope.graphId, { agents, signal });
      return {
        run: (role: "extract" | "connect" | "wrap_up", turns: Turn[]) =>
          step(scope, role, turns, true),
        close: () => builds.delete(scope.graphId),
      };
    },
  };
}
export type BoardEngine = ReturnType<typeof createAgentBoard>;
