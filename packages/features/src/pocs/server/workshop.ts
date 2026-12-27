import type { Agents, BuildTask } from "@app/agents";
import {
  AccountError,
  ModelUnavailableError,
  noteSessions,
  accountKey,
  type AccountRef,
  type ActiveAccount,
  captionKey,
  outcomeOf,
  type GraphNode,
  type GraphStore,
  type IdeaObserver,
  type OccurrenceTranscript,
  type Poc,
  type PocReference,
  type PocStore,
  type PocVersion,
  type SettingsStore,
  type TranscriptStore,
  type VisualNoteStore,
} from "@app/contracts";
import type { NoteDraft } from "../note-idea";
import { automaticIdea, includesPrivateText, makeDraft, privateDetails } from "./note-build";
import { extractHtml, namesToAvoid, problemsWith, refsIn, withoutOwnPolicy } from "./check";
import { finishPage, originalPage } from "./page";

import { LIBRARIES } from "./policy";
import { linesAround, numberLines } from "./source-lines";

export const MAX_AUTOMATIC = 3;
/** Prototypes have an allowance of their own, so they never use up the graph's. */
const MAX_CALLS = 60;

/** An idea nobody has touched for this long has settled enough to build. */
const SETTLE_MS = 45_000;
const SWEEP_MS = 15_000;
/** Changes to a graph come in bursts; they are looked at together. */
const CONSIDER_MS = 4_000;
/** An action such as "let's mock that up" is a request to see something. */
const ASKS_TO_SEE = /\b(?:mock|prototype|wireframe|sketch|demo|proof of concept|poc)\b/i;

export type WorkshopDeps = {
  pocs: PocStore;
  notes: VisualNoteStore;
  graph: GraphStore;
  transcripts: TranscriptStore;
  settings: SettingsStore;
  activeAccount: ActiveAccount;
  agentsFor: (
    account: AccountRef,
    occurrenceId: number | null,
  ) => Pick<Agents, "writeBrief" | "assessIdea" | "buildDemo">;
};

type Approval = { key: string; agents: ReturnType<WorkshopDeps["agentsFor"]> };
type Job = {
  account: Approval;
  pocId: number;
  occurrenceId: number | null;
  draft?: NoteDraft;
  /** What to change; undefined to build from the idea. */
  request?: string;
  /** Lines that asked for the change. */
  lines?: PocReference[];
  /** A version that failed its test, and what was wrong. */
  repair?: { version: PocVersion; problems: string[] };
  stop: AbortController;
};

export type Progress = { doing: string; written: number };
export type TestResult = { problems: string[]; dead: string[]; empty: boolean };

export class WorkshopError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Builds prototypes in the background, one at a time, so a build never slows down the recording or the
 * graph. Each goes from idea to brief to page, is checked here, then waits to be tried in the app.
 */
export function createWorkshop(deps: WorkshopDeps) {
  const { pocs, graph, transcripts, settings, activeAccount, agentsFor } = deps;
  const approval = async (occurrenceId: number | null, noteId?: string): Promise<Approval> => {
    const selected = await activeAccount.require();
    const note = occurrenceId === null && noteId ? await deps.notes.get(noteId) : undefined;
    const parent = occurrenceId ?? (note ? noteSessions(note).values().next().value : null) ?? null;
    return { key: accountKey(selected), agents: agentsFor(selected, parent) };
  };
  async function checkedAgents(expected: Approval) {
    const selected = await activeAccount.require();
    if (accountKey(selected) !== expected.key)
      throw new AccountError("changed", "Copilot account changed. Check the account and retry.");
    return expected.agents;
  }
  const queue: Job[] = [];
  let running: Job | undefined;
  const progress = new Map<number, Progress>();
  const calls = new Map<number | string, number>();
  /** Only an original build can hand its approval to one browser-triggered repair. */
  const repairAccounts = new Map<number, Approval>();
  /** Strong ideas waiting for the conversation to move on, by `rootId`. */
  const settling = new Map<string, { occurrenceId: number; why: string; account: Approval }>();
  /** When each idea was last judged, so an unchanged one is never paid for twice. */
  const judged = new Map<string, number>();
  const considering = new Map<number, ReturnType<typeof setTimeout>>();

  function spend(occurrenceId: number | string) {
    const used = calls.get(occurrenceId) ?? 0;
    if (used >= MAX_CALLS) {
      throw new WorkshopError(429, "This source has used up its allowance for prototypes.");
    }
    calls.set(occurrenceId, used + 1);
  }

  // ---- the graph behind a prototype ----

  async function graphOf(occurrenceId: number) {
    const current = (await graph.listGraphs(occurrenceId)).find((item) => item.state === "current");
    if (!current) return { nodes: [] as GraphNode[], quotes: [] };
    const [{ nodes }, quotes] = await Promise.all([
      graph.getGraph(current.id),
      graph.quotes(current.id),
    ]);
    return { nodes, quotes };
  }

  async function sourceOf(poc: Poc, transcript: OccurrenceTranscript, job: Job) {
    const { nodes, quotes } = await graphOf(transcript.occurrence.id);
    const ideas = new Set(
      nodes.filter((node) => poc.ideas.includes(node.rootId)).map((node) => node.id),
    );
    const known = poc.versions.find((version) => version.state === "ready")?.references ?? [];
    const asked = new Set(
      [...known, ...(job.lines ?? [])].map((item) => captionKey(item.sessionId, item.captionId)),
    );
    const near = linesAround(
      transcript.captions,
      quotes.filter((quote) => ideas.has(quote.nodeId)),
    );
    const wanted = new Set(near.map((caption) => captionKey(caption.sessionId, caption.id)));
    const captions = transcript.captions.filter((caption) => {
      const key = captionKey(caption.sessionId, caption.id);
      return wanted.has(key) || asked.has(key);
    });
    const idea = nodes.find((node) => node.rootId === poc.ideas[0]);
    return { lines: numberLines(captions, known), idea };
  }

  // ---- one job ----

  async function run(job: Job) {
    const poc = await pocs.get(job.pocId);
    if (!poc) return;
    const transcript =
      poc.occurrenceId !== null ? await transcripts.getOccurrence(poc.occurrenceId) : undefined;
    if (poc.occurrenceId !== null && !transcript) throw new Error("The meeting is gone");
    const { signal } = job.stop;
    const latest = poc.versions.find((version) => version.state === "ready");
    const basis = job.repair?.version ?? job.draft ?? latest ?? poc.draft;
    const pins = basis?.pins ?? [];
    const speakers = transcript?.occurrence.speakers.map((speaker) => speaker.name) ?? [];
    const names = namesToAvoid(speakers);
    const { lines, idea } =
      transcript && !job.draft && !job.repair
        ? await sourceOf(poc, transcript, job)
        : { lines: [], idea: undefined };
    const retained = job.repair?.version.references ?? (job.draft ? latest?.references : undefined);
    const show = (doing: string) => progress.set(poc.id, { doing, written: 0 });

    let brief = basis?.brief;
    if (!brief) {
      if (!transcript) throw new Error("Missing brief");
      await pocs.update(poc.id, { state: "briefing", error: null });
      show("Working out what to build");
      if (poc.occurrenceId === null) throw new Error("Missing meeting");
      const agents = await checkedAgents(job.account);
      spend(poc.occurrenceId);
      const answer = await agents.writeBrief({ title: idea?.title ?? poc.title, lines }, signal);
      brief = answer.value;
      await pocs.update(poc.id, { title: brief.title });
    }

    const first = pins[0];
    const sensitive = first ? await privateDetails({ pins, brief }, transcripts) : undefined;
    const automatic = first && poc.origin === "automatic" && !latest && poc.occurrenceId === null;

    async function write(doing: string, task: BuildTask) {
      signal.throwIfAborted();
      if (automatic) {
        const note = await deps.notes.get(first.noteId);
        if (
          !note ||
          !(await pocs.automaticNotesSince()) ||
          automaticIdea(note, [])?.id !== first.pinId ||
          note.pins.find((pin) => pin.id === first.pinId)?.text !== brief?.does[0]
        )
          throw new Error("This source is no longer eligible");
      }
      show(doing);
      const agents = await checkedAgents(job.account);
      spend(job.occurrenceId ?? first.noteId);
      const answer = await agents.buildDemo(
        {
          task,
          libraries: LIBRARIES,
          visual: pins.length > 0,
          onProgress: (text) => progress.set(poc!.id, { doing, written: text.split("\n").length }),
        },
        signal,
      );
      const page = extractHtml(answer.text);
      return { ...answer, page: page && withoutOwnPolicy(page) };
    }

    let task: BuildTask;
    let doing: string;
    if (job.repair) {
      await pocs.update(poc.id, { state: "repairing" });
      const html = await pocs.html(job.repair.version.id);
      doing = "Fixing what did not work";
      task = { kind: "repair", html: html && originalPage(html), problems: job.repair.problems };
    } else if (job.request) {
      await pocs.update(poc.id, { state: "building", error: null });
      const html = latest && (await pocs.html(latest.id));
      if (!html) throw new Error("There is no working version to change");
      doing = "Making the change";
      task = {
        kind: "revise",
        brief,
        lines,
        names: job.draft ? [] : names,
        html: originalPage(html),
        request: job.request,
      };
    } else {
      await pocs.update(poc.id, { state: "building", error: null, moved: false });
      doing = "Drawing the first version";
      task = { kind: "build", brief, lines, names };
    }

    const rules = { refs: [...(retained ?? lines), ...pins].map((line) => line.ref), speakers };
    const check = (page?: string) => {
      const problems = problemsWith(page, rules);
      if (page && pins.length) {
        if (sensitive && includesPrivateText(page, sensitive))
          problems.push("Remove names, photos, email addresses and direct quotes.");
        const used = new Set(refsIn(page, rules.refs));
        for (const { ref } of pins) {
          if (!used.has(ref))
            problems.push(`Mark the corresponding control with data-ref="${ref}".`);
        }
      }
      return problems;
    };
    let written = await write(doing, task);
    await pocs.update(poc.id, { state: "checking" });
    let problems = check(written.page);
    if (problems.length > 0) {
      await pocs.update(poc.id, { state: "repairing" });
      written = await write("Fixing what did not work", {
        kind: "repair",
        html: written.page,
        problems,
      });
      problems = check(written.page);
      if (problems.length > 0) throw new Error(problems[0]);
    }

    signal.throwIfAborted();
    const used = new Set(refsIn(written.page!, rules.refs));
    const version = await pocs.addVersion({
      pocId: poc.id,
      request: job.repair ? job.repair.version.request : (job.request ?? null),
      brief,
      pins,
      references: (retained ?? lines)
        .filter((line) => used.has(line.ref))
        .map(({ ref, sessionId, captionId }) => ({ ref, sessionId, captionId })),
      html: finishPage(written.page!),
      model: written.model ?? null,
      durationMs: written.durationMs,
    });
    if (job.repair) {
      await pocs.setVersionState(job.repair.version.id, "failed");
    } else repairAccounts.set(version.id, job.account);
    show("Trying it out");
    await pocs.update(poc.id, { state: "testing" });
  }

  /** A failed change leaves the working version in place; a failed first build says so. */
  async function giveUp(pocId: number, stopped: boolean, error?: unknown) {
    const poc = await pocs.get(pocId);
    if (!poc) return;
    const works = poc.versions.some((version) => version.state === "ready");
    if (!stopped && (error instanceof AccountError || error instanceof ModelUnavailableError)) {
      await pocs.update(pocId, {
        state: works ? "ready" : "failed",
        error:
          error instanceof ModelUnavailableError
            ? error.message
            : "Check your Copilot account and try again.",
      });
      return;
    }
    await pocs.update(
      pocId,
      works
        ? {
            state: "ready",
            error: stopped ? null : "That change did not work, so nothing changed.",
          }
        : stopped
          ? { state: "cancelled", error: null }
          : { state: "failed", error: "I couldn't get this one working." },
    );
  }

  function pump() {
    if (running) return;
    const job = queue.shift();
    if (!job) return;
    running = job;
    void run(job)
      .catch(async (error) => {
        console.error(`Prototype ${job.pocId}: ${error instanceof Error ? error.message : error}`);
        if (job.repair) await pocs.setVersionState(job.repair.version.id, "failed");
        await giveUp(job.pocId, job.stop.signal.aborted, error);
      })
      .catch(() => {})
      .finally(async () => {
        const poc = await pocs.get(job.pocId).catch(() => undefined);
        if (poc?.state !== "testing") progress.delete(job.pocId);
        running = undefined;
        pump();
      });
  }

  function enqueue(job: Omit<Job, "stop">, first = false) {
    const full = { ...job, stop: new AbortController() };
    if (first) queue.unshift(full);
    else queue.push(full);
    pump();
  }

  const isBusy = (pocId: number) =>
    running?.pocId === pocId || queue.some((job) => job.pocId === pocId);

  // ---- asking for one ----

  async function build(
    occurrenceId: number,
    rootId: string,
    origin: Poc["origin"],
    why: string,
    expected?: Approval,
  ): Promise<Poc> {
    const account = expected ?? (await approval(occurrenceId));
    const existing = (await pocs.list({ occurrenceId })).find((poc) => poc.ideas.includes(rootId));
    if (existing) {
      const dead = existing.state === "failed" || existing.state === "cancelled";
      if (dead && !isBusy(existing.id)) await again(existing.id, account);
      return (await pocs.get(existing.id))!;
    }
    const { nodes } = await graphOf(occurrenceId);
    const idea = nodes.find((node) => node.rootId === rootId);
    if (!idea) throw new WorkshopError(404, "That idea is gone");
    const poc = await pocs.create({
      occurrenceId,
      title: idea.title,
      why,
      origin,
      ideas: [rootId],
    });
    enqueue({ pocId: poc.id, occurrenceId, account });
    return poc;
  }

  async function again(pocId: number, expected?: Approval) {
    const poc = await pocs.get(pocId);
    if (!poc) throw new WorkshopError(404, "No such prototype");
    const account =
      expected ??
      (await approval(
        poc.occurrenceId,
        poc.draft?.pins[0]?.noteId ?? poc.versions[0]?.pins[0]?.noteId,
      ));
    if (isBusy(pocId)) throw new WorkshopError(409, "It is already being built");
    await pocs.update(pocId, { state: "queued", error: null });
    enqueue({ pocId, occurrenceId: poc.occurrenceId, account });
  }

  async function fromNote(
    draft: NoteDraft,
    base?: Poc,
    origin: Poc["origin"] = "asked",
    expected?: Approval,
  ) {
    const account = expected ?? (await approval(base?.occurrenceId ?? null, draft.pins[0]?.noteId));
    if (base && (isBusy(base.id) || base.state !== "ready"))
      throw new WorkshopError(409, "Wait for the current build first.");
    if (base && origin !== "asked") throw new WorkshopError(409, "A revision needs your approval.");
    const poc =
      base ??
      (await pocs.create({
        occurrenceId: null,
        draft,
        title: draft.brief.title,
        ideas: [],
        origin,
        why: `From ${draft.pins.length === 1 ? "a pin" : `${draft.pins.length} pins`} on a visual note`,
      }));
    enqueue({
      account,
      pocId: poc.id,
      occurrenceId: poc.occurrenceId,
      draft,
      request: base ? draft.brief.does[0] : undefined,
    });
    if (base) await pocs.update(base.id, { state: "queued", error: null });
    return poc;
  }

  // ---- building on its own ----

  async function mayBuildAlone(occurrenceId: number) {
    const { autoPocs, liveGraphConsentAt } = await settings.get();
    if (!autoPocs || liveGraphConsentAt === null) return undefined;
    const found = await transcripts.getOccurrence(occurrenceId);
    return found && !(await transcripts.hasLegacyRestriction({ occurrenceId })) ? found : undefined;
  }

  /** Looks at new and changed ideas, and remembers the strong ones until they have settled. */
  async function consider(occurrenceId: number) {
    const transcript = await mayBuildAlone(occurrenceId);
    if (!transcript) return;
    const { nodes, quotes } = await graphOf(occurrenceId);
    const existing = await pocs.list({ occurrenceId });

    for (const poc of existing) {
      const [latest] = poc.versions;
      const idea = nodes.find((node) => node.rootId === poc.ideas[0]);
      // The meeting went on improving it after the page was written.
      if (latest && idea && !poc.moved && idea.updatedAt > latest.createdAt) {
        await pocs.update(poc.id, { moved: true });
      }
    }

    const taken = new Set(existing.flatMap((poc) => poc.ideas));
    const ideas = nodes.filter(
      (node) =>
        (node.type === "proposal" || (node.type === "action" && ASKS_TO_SEE.test(node.title))) &&
        outcomeOf(node.status) !== "dropped" &&
        !taken.has(node.rootId) &&
        (judged.get(node.rootId) ?? 0) < node.updatedAt,
    );
    if (ideas.length === 0) return;

    const byKey = new Map(
      transcript.captions.map((caption) => [captionKey(caption.sessionId, caption.id), caption]),
    );
    const candidates = ideas.map(({ id, title, status }) => ({
      title,
      status,
      lines: linesAround(
        [...byKey.values()],
        quotes.filter((quote) => quote.nodeId === id),
      ),
    }));
    const selected = await activeAccount.require();
    const agents = agentsFor(selected, occurrenceId);
    spend(occurrenceId);
    const answer = await agents.assessIdea({ ideas: candidates, existing });

    const verdicts = answer.value.ideas;
    for (const [index, idea] of ideas.entries()) {
      judged.set(idea.rootId, idea.updatedAt);
      const found = verdicts.find((item) => item.id === `i${index + 1}`);
      if (!found) continue;
      const verdict = found.verdict;
      const why = found.why.trim();
      const same = existing.find((poc) => `p${poc.id}` === found.sameAs);
      if (same && verdict !== "no") {
        await pocs.addIdea(same.id, idea.rootId);
        await pocs.update(same.id, { moved: true });
        continue;
      }
      await pocs.saveSuggestion({ occurrenceId, rootId: idea.rootId, verdict, why });
      if (verdict === "strong")
        settling.set(idea.rootId, {
          occurrenceId,
          why,
          account: { key: accountKey(selected), agents },
        });
      else settling.delete(idea.rootId);
    }
  }

  /** Builds the strong ideas that have settled: nobody has touched them for a while, or the meeting is over. */
  async function buildSettled(only?: number) {
    for (const [rootId, { occurrenceId, why, account }] of settling) {
      if (only !== undefined && occurrenceId !== only) continue;
      const { nodes } = await graphOf(occurrenceId);
      const idea = nodes.find((node) => node.rootId === rootId);
      if (!idea || outcomeOf(idea.status) === "dropped") {
        settling.delete(rootId);
        continue;
      }
      if (only === undefined && Date.now() - idea.updatedAt < SETTLE_MS) continue;
      settling.delete(rootId);
      const built = (await pocs.list({ occurrenceId })).filter((poc) => poc.origin === "automatic");
      if (built.length >= MAX_AUTOMATIC || !(await mayBuildAlone(occurrenceId))) continue;
      await build(occurrenceId, rootId, "automatic", why, account);
    }
  }

  const quietly = (work: Promise<unknown>) =>
    void work.catch((error) =>
      console.error(`Prototypes: ${error instanceof Error ? error.message : error}`),
    );
  setInterval(() => settling.size > 0 && quietly(buildSettled()), SWEEP_MS).unref?.();

  async function considerNotes() {
    const since = await pocs.automaticNotesSince();
    if (since === null) return;
    const notes = (await deps.notes.list()).filter((note) => note.createdAt >= since);
    if (!notes.length) return;
    const existing = await pocs.list();
    for (const note of notes) {
      const pin = automaticIdea(note, existing);
      if (!pin) continue;
      const fingerprint = new Bun.CryptoHasher("sha256")
        .update(pin.text.toLowerCase().replace(/\W+/g, " "))
        .digest("hex");
      const account = await approval(null, note.id);
      if (!(await pocs.claimNoteBuild(note.id, fingerprint))) continue;
      existing.push(
        await fromNote(
          makeDraft(note, [pin], {
            goal: pin.text,
            audience: "Someone using this screen",
            unchanged: "The sketched layout and flow",
          }),
          undefined,
          "automatic",
          account,
        ),
      );
    }
  }
  const noteSweep = setInterval(() => quietly(considerNotes()), SWEEP_MS);
  noteSweep.unref?.();

  const observer: IdeaObserver = {
    changed({ occurrenceId }) {
      clearTimeout(considering.get(occurrenceId));
      const timer = setTimeout(() => quietly(consider(occurrenceId)), CONSIDER_MS);
      timer.unref?.();
      considering.set(occurrenceId, timer);
    },
    settled({ occurrenceId }) {
      clearTimeout(considering.get(occurrenceId));
      quietly(consider(occurrenceId).then(() => buildSettled(occurrenceId)));
    },
  };

  // A build the last run of the server never finished cannot be picked up; offer to try again.
  quietly(
    pocs.unfinished().then(async (left) => {
      for (const poc of left) await giveUp(poc.id, true);
    }),
  );

  return {
    observer,
    build,
    fromNote,
    considerNotes,
    stopNoteSweep: () => clearInterval(noteSweep),
    again,
    progress: (pocId: number) => progress.get(pocId),

    /** Makes a new version. The one on screen stays until it is ready. */
    async change(pocId: number, request: string | undefined, lines: PocReference[] = []) {
      const poc = await pocs.get(pocId);
      if (!poc) throw new WorkshopError(404, "No such prototype");
      const account = await approval(
        poc.occurrenceId,
        poc.versions[0]?.pins[0]?.noteId ?? poc.draft?.pins[0]?.noteId,
      );
      if (isBusy(pocId) || poc.state === "testing")
        throw new WorkshopError(409, "It is already being changed");
      enqueue({ pocId, occurrenceId: poc.occurrenceId, request, lines, account });
      // Said again from the idea: the page is written from what the meeting made of it since.
      if (!request) await pocs.update(pocId, { moved: false });
    },

    async cancel(pocId: number) {
      const waiting = queue.findIndex((job) => job.pocId === pocId);
      if (waiting !== -1) {
        queue.splice(waiting, 1);
        await giveUp(pocId, true);
      } else if (running?.pocId === pocId) running.stop.abort();
      progress.delete(pocId);
    },

    /** What happened when the app opened a version. A page that fails gets one repair. */
    async tested(versionId: number, pocId: number, result: TestResult) {
      const poc = await pocs.get(pocId);
      const version = poc?.versions.find((item) => item.id === versionId);
      if (!poc || !version || version.state !== "testing") return;
      const account = repairAccounts.get(versionId);
      repairAccounts.delete(versionId);
      const problems = [...result.problems];
      if (result.empty) problems.push("The page is blank when it opens.");
      // One button that does nothing can be fair ("Undo" with nothing to undo); several are not.
      if (result.dead.length >= 3) {
        problems.push(`These buttons do nothing: ${result.dead.join(", ")}.`);
      }

      if (problems.length === 0) {
        await pocs.setVersionState(versionId, "ready");
        await pocs.update(pocId, { state: "ready", error: null });
        progress.delete(pocId);
      } else if (!account || isBusy(pocId)) {
        await pocs.setVersionState(versionId, "failed");
        progress.delete(pocId);
        await giveUp(pocId, false);
      } else {
        enqueue(
          { pocId, occurrenceId: poc.occurrenceId, account, repair: { version, problems } },
          true,
        );
      }
    },
  };
}

export type Workshop = ReturnType<typeof createWorkshop>;
