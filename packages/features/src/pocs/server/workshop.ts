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
  type IdeaSnapshot,
  type PocIdea,
  type IdeaEdit,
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
import {
  automaticIdea,
  includesPrivateText,
  privateDetails,
} from "@app/features/pocs/server/note-build";
import {
  extractHtml,
  namesToAvoid,
  problemsWith,
  refsIn,
  withoutOwnPolicy,
} from "@app/features/pocs/server/check";
import { finishPage, originalPage } from "@app/features/pocs/server/page";

import { LIBRARIES } from "@app/features/pocs/server/policy";
import { linesAround, numberLines } from "@app/features/pocs/server/source-lines";
import {
  briefInput,
  ideaGraph,
  ideasFor,
  normalTitle,
  noteSource,
} from "@app/features/pocs/server/ideas";

/** Prototypes have an allowance of their own, so they never use up the graph's. */
const MAX_CALLS = 60;

const CONSIDER_MS = 500;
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
  ) => Pick<Agents, "writeBrief" | "screenActions" | "assessIdea" | "buildDemo">;
};

type Approval = { key: string; agents: ReturnType<WorkshopDeps["agentsFor"]> };
type Job = {
  account: Approval;
  input?: { snapshot: IdeaSnapshot; lines: ReturnType<typeof numberLines>; draft?: Poc["draft"] };
  pocId: number;
  occurrenceId: number | null;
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
  const { pocs, transcripts, settings, activeAccount, agentsFor } = deps;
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
  /** When each idea was last judged, so an unchanged one is never paid for twice. */
  const judged = new Map<string, number>();
  const considering = new Map<number, ReturnType<typeof setTimeout>>();
  const capturing = new Set<number>();
  const revisit = new Set<number>();
  const starting = new Set<number>();

  function spend(occurrenceId: number | string) {
    const used = calls.get(occurrenceId) ?? 0;
    if (used >= MAX_CALLS) {
      throw new WorkshopError(429, "This source has used up its allowance for prototypes.");
    }
    calls.set(occurrenceId, used + 1);
  }

  // ---- the graph behind a prototype ----

  function ideas(occurrenceId: number, existing: Poc[], requested?: string) {
    return ideasFor(
      deps,
      occurrenceId,
      existing,
      (id) =>
        (running?.pocId === id ? running : queue.find((job) => job.pocId === id))?.input?.snapshot,
      requested,
    );
  }

  async function freeze(
    occurrenceId: number,
    card: PocIdea,
    poc?: Poc,
  ): Promise<NonNullable<Job["input"]>> {
    const { snapshot, note } = card;
    if (note) {
      const draft = await noteSource(deps, occurrenceId, note.noteId);
      if (
        !draft ||
        draft.pins[0].pinId !== note.pinId ||
        draft.brief.does[0] !== snapshot.requirements[0] ||
        includesPrivateText(briefInput(snapshot), await privateDetails(draft, transcripts))
      )
        throw new WorkshopError(409, "Check the visual note and remove any private details.");
      draft.brief.title = snapshot.title;
      if (snapshot.notes) draft.brief.does.push(snapshot.notes);
      return { snapshot, draft, lines: [] };
    }
    const transcript = await transcripts.getOccurrence(occurrenceId);
    if (!transcript) throw new WorkshopError(404, "The meeting is gone");
    const known = poc?.versions.find((v) => v.state === "ready")?.references ?? [];
    const wanted = new Set(
      [...known, ...card.quotes].map((r) => captionKey(r.sessionId, r.captionId)),
    );
    const lines = numberLines(
      transcript.captions.filter((c) => wanted.has(captionKey(c.sessionId, c.id))),
      known,
    );
    return { snapshot, lines };
  }

  async function sourceOf(poc: Poc, transcript: OccurrenceTranscript, job: Job) {
    const { nodes, quotes } = await ideaGraph(deps, transcript.occurrence.id);
    const ideas = new Set(
      nodes.filter((node) => poc.ideas.includes(node.rootId)).map((node) => node.id),
    );
    const known = poc.versions.find((version) => version.state === "ready")?.references ?? [];
    const asked = new Set(
      [...known, ...(job.lines ?? [])].map((item) => captionKey(item.sessionId, item.captionId)),
    );
    const near = job.request
      ? []
      : linesAround(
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
    const basis = job.repair?.version ?? job.input?.draft ?? latest ?? poc.draft;
    const pins = basis?.pins ?? [];
    const speakers = transcript?.occurrence.speakers.map((speaker) => speaker.name) ?? [];
    const names = namesToAvoid(speakers);
    const { lines, idea } = job.input
      ? { lines: job.input.lines, idea: undefined }
      : transcript && !pins.length && !job.repair
        ? await sourceOf(poc, transcript, job)
        : { lines: [], idea: undefined };
    const retained =
      job.repair?.version.references ?? (pins.length ? latest?.references : undefined);
    const show = (doing: string) => progress.set(poc.id, { doing, written: 0 });

    let brief = job.input && !pins.length ? undefined : basis?.brief;
    if (!brief) {
      if (!transcript) throw new Error("Missing brief");
      await pocs.update(poc.id, { state: "briefing", error: null });
      show("Working out what to build");
      if (poc.occurrenceId === null) throw new Error("Missing meeting");
      const agents = await checkedAgents(job.account);
      spend(poc.occurrenceId);
      const title = job.input ? briefInput(job.input.snapshot) : (idea?.title ?? poc.title);
      const answer = await agents.writeBrief({ title, lines }, signal);
      brief = answer.value;
      if (!latest) await pocs.update(poc.id, { title: job.input?.snapshot.title ?? brief.title });
    }

    const first = pins[0];
    const { occurrenceId } = poc;
    const sensitive = first ? await privateDetails({ pins, brief }, transcripts) : undefined;

    async function write(doing: string, task: BuildTask) {
      signal.throwIfAborted();
      if (first && (job.input || !latest || job.repair)) {
        const note = await deps.notes.get(first.noteId);
        if (
          !note ||
          occurrenceId === null ||
          noteSessions(note).size !== 1 ||
          !noteSessions(note).has(occurrenceId) ||
          (await transcripts.hasLegacyRestriction({ occurrenceId })) ||
          automaticIdea(note, [])?.id !== first.pinId ||
          !brief ||
          note.pins.find((pin) => pin.id === first.pinId)?.text !== brief.does[0] ||
          (sensitive && includesPrivateText([brief.title, ...brief.does].join(" "), sensitive))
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
    } else if (job.request || (job.input && latest)) {
      await pocs.update(poc.id, { state: "building", error: null });
      const html = latest && (await pocs.html(latest.id));
      if (!html) throw new Error("There is no working version to change");
      doing = "Making the change";
      task = {
        kind: "revise",
        brief,
        lines,
        names: pins.length ? [] : names,
        html: originalPage(html),
        request:
          job.request ??
          `Update this prototype to reflect the reviewed idea:\n${briefInput(job.input!.snapshot)}`,
      };
    } else {
      await pocs.update(poc.id, { state: "building", error: null, moved: false });
      doing = "Drawing the first version";
      task = { kind: "build", brief, lines, names: pins.length ? [] : names };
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
      request: job.repair
        ? job.repair.version.request
        : (job.request ?? (latest && job.input ? "Updated from the reviewed idea" : null)),
      snapshot: job.repair?.version.snapshot ?? job.input?.snapshot ?? latest?.snapshot,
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

  async function withIdea<T>(
    occurrenceId: number,
    rootId: string,
    revision: string | undefined,
    action: (card: PocIdea, cards: PocIdea[], poc?: Poc) => Promise<T>,
  ) {
    if (starting.has(occurrenceId))
      throw new WorkshopError(409, "Another idea is being saved. Try again.");
    starting.add(occurrenceId);
    try {
      const existing = await pocs.list({ occurrenceId });
      const cards = await ideas(occurrenceId, existing, rootId);
      const card = cards.find((c) => c.roots.includes(rootId));
      if (!card) throw new WorkshopError(404, "That idea is no longer available.");
      if (revision !== undefined && revision !== card.revision)
        throw new WorkshopError(409, "This idea changed. Review it before trying again.");
      return await action(
        card,
        cards,
        existing.find((p) => p.id === card.pocId),
      );
    } finally {
      starting.delete(occurrenceId);
    }
  }

  function build(occurrenceId: number, rootId: string, revision?: string) {
    return withIdea(occurrenceId, rootId, revision, async (card, _, existing) => {
      if (existing) return existing;
      const account = await approval(occurrenceId);
      const input = await freeze(occurrenceId, card);
      const poc = await pocs.create({
        occurrenceId,
        title: card.snapshot.title,
        draft: input.draft,
        why: card.why,
        origin: "asked",
        ideas: card.roots,
      });
      enqueue({ pocId: poc.id, occurrenceId, account, input });
      return poc;
    });
  }

  function editIdea(occurrenceId: number, rootId: string, revision: string, edit: IdeaEdit) {
    return withIdea(occurrenceId, rootId, revision, async (card, cards, poc) => {
      if (card.rootId !== rootId || (poc && (edit.link || edit.dismissed)))
        throw new WorkshopError(409, "This idea is already part of a prototype.");
      const target = cards.find((c) => c.rootId === edit.link);
      if (edit.link && (!target || target.note || card.note || edit.link !== card.related))
        throw new WorkshopError(409, "That suggestion is no longer available.");
      const current = (await pocs.suggestions(occurrenceId)).find((row) => row.rootId === rootId);
      if (!current) {
        if (!poc) throw new WorkshopError(404, "No such idea");
        await pocs.saveSuggestion({ occurrenceId, rootId, why: card.why, verdict: "possible" });
      }
      await pocs.editSuggestion(occurrenceId, rootId, { ...current?.edit, ...edit });
      if (target?.pocId) for (const root of card.roots) await pocs.addIdea(target.pocId, root);
    });
  }

  async function again(pocId: number) {
    const poc = await pocs.get(pocId);
    if (!poc) throw new WorkshopError(404, "No such prototype");
    const account = await approval(
      poc.occurrenceId,
      poc.draft?.pins[0]?.noteId ?? poc.versions[0]?.pins[0]?.noteId,
    );
    if (poc.state !== "failed" && poc.state !== "cancelled")
      throw new WorkshopError(409, "Only stopped or failed builds can be retried.");
    let input: Job["input"];
    if (poc.occurrenceId !== null && poc.ideas.length) {
      const id = poc.occurrenceId;
      const card = (await ideas(id, [poc])).find((item) => item.pocId === poc.id);
      if (!card) throw new WorkshopError(409, "This source is no longer available.");
      input = await freeze(id, card, poc);
    }
    if (isBusy(pocId)) throw new WorkshopError(409, "It is already being built");
    await pocs.update(pocId, { state: "queued", error: null });
    enqueue({ pocId, occurrenceId: poc.occurrenceId, account, input });
  }

  // ---- capturing ideas ----

  async function mayCapture(occurrenceId: number) {
    const { autoPocs, liveGraphConsentAt } = await settings.get();
    return (
      autoPocs &&
      liveGraphConsentAt !== null &&
      !(await transcripts.hasLegacyRestriction({ occurrenceId }))
    );
  }

  async function consider(occurrenceId: number) {
    if (!(await mayCapture(occurrenceId))) return;
    const transcript = await transcripts.getOccurrence(occurrenceId);
    if (!transcript) return;
    const { nodes, quotes } = await ideaGraph(deps, occurrenceId);
    const existing = await pocs.list({ occurrenceId });

    const saved = await pocs.suggestions(occurrenceId);
    const taken = new Set(
      saved.filter((row) => row.edit?.dismissed || row.verdict !== "no").map((row) => row.rootId),
    );
    for (const poc of existing) for (const root of poc.ideas) taken.add(root);
    const eligible = nodes.filter(
      (node) =>
        (node.type === "proposal" || node.type === "action") &&
        outcomeOf(node.status) !== "dropped" &&
        !taken.has(node.rootId) &&
        (judged.get(`${occurrenceId}:${node.rootId}`) ?? 0) < node.updatedAt,
    );
    if (!eligible.length) return;
    const selected = await activeAccount.require();
    const agents = agentsFor(selected, occurrenceId);
    const candidates: GraphNode[] = [];
    const actions: GraphNode[] = [];
    for (const node of eligible) {
      if (node.type === "proposal" || ASKS_TO_SEE.test(node.title)) candidates.push(node);
      else actions.push(node);
    }
    // Reserve a call for the full assessment, even when the screen has multiple batches.
    while (actions.length && (calls.get(occurrenceId) ?? 0) < MAX_CALLS - 1) {
      const { value } = await agents.screenActions(
        actions.map((node) => node.title),
        () => spend(occurrenceId),
      );
      if (!value.length) break;
      for (const [i, node] of actions.splice(0, value.length).entries()) {
        if (value[i]) candidates.push(node);
        else judged.set(`${occurrenceId}:${node.rootId}`, node.updatedAt);
      }
      if (!(await mayCapture(occurrenceId))) return;
    }
    if (!candidates.length) return;
    const cards = (await ideas(occurrenceId, existing)).filter((card) => !card.note);
    const inputs = candidates.map(({ id, title, status }) => ({
      title,
      status,
      lines: linesAround(
        transcript.captions,
        quotes.filter((quote) => quote.nodeId === id),
      ),
    }));
    spend(occurrenceId);
    const answer = await agents.assessIdea({
      ideas: inputs,
      existing: cards.map(({ snapshot }, i) => ({
        id: `q${i + 1}`,
        title: [...new Set([snapshot.title, ...snapshot.requirements])].join(" · ").slice(0, 600),
      })),
    });
    if (
      !(await mayCapture(occurrenceId)) ||
      accountKey(await activeAccount.require()) !== accountKey(selected)
    )
      return;

    const verdicts = answer.value.ideas;
    const builtNow = await pocs.list({ occurrenceId });
    const matches = new Map(cards.map((card, i) => [`q${i + 1}`, card.rootId]));
    const titleKey = (node: GraphNode) => `${node.topicId ?? ""}:${normalTitle(node.title)}`;
    const titles = new Map<string, string>();
    for (const card of cards) {
      const main = nodes.find((n) => n.rootId === card.rootId);
      if (main) titles.set(titleKey(main), card.rootId);
    }
    for (const [index, idea] of candidates.entries()) {
      const found = verdicts.find((item) => item.id === `i${index + 1}`);
      if (!found) continue;
      judged.set(`${occurrenceId}:${idea.rootId}`, idea.updatedAt);
      const verdict = found.verdict;
      const why = found.why.trim();
      const key = titleKey(idea);
      const match = found.sameAs && matches.get(found.sameAs);
      const parent =
        found.relation === "same" || found.relation === "conflict"
          ? match || undefined
          : found.relation === "new"
            ? titles.get(key)
            : undefined;
      const target = parent === idea.rootId ? undefined : parent;
      await pocs.saveSuggestion({
        occurrenceId,
        rootId: idea.rootId,
        verdict,
        why,
        context: {
          parent: target,
          conflict: found.relation === "conflict",
          related: found.relation === "related" && match ? match : undefined,
          open: found.open,
        },
      });
      if (verdict === "no") continue;
      matches.set(found.id, target ?? idea.rootId);
      titles.set(key, target ?? idea.rootId);
      const built = builtNow.find((p) => target && p.ideas.includes(target));
      if (built) {
        await pocs.addIdea(built.id, idea.rootId);
        await pocs.update(built.id, { moved: true });
      }
    }
  }

  const quietly = (work: Promise<unknown>) =>
    void work.catch((error) =>
      console.error(`Prototypes: ${error instanceof Error ? error.message : error}`),
    );

  async function considerNote(noteId: string, expectedAccount: string) {
    if (!(await settings.get()).autoPocs) return;
    const note = await deps.notes.get(noteId);
    if (!note) return;
    const parents = noteSessions(note);
    const [occurrenceId] = parents;
    if (parents.size !== 1 || (await transcripts.hasLegacyRestriction({ occurrenceId }))) return;
    const existing = await pocs.list({ occurrenceId });
    const pin = automaticIdea(note, existing);
    if (!pin) return;
    if (!(await noteSource(deps, occurrenceId, noteId))) return;
    if (accountKey(await activeAccount.require()) !== expectedAccount) return;
    const fingerprint = new Bun.CryptoHasher("sha256")
      .update(`${occurrenceId}:${normalTitle(pin.text)}`)
      .digest("hex");
    await pocs.saveSuggestion({
      occurrenceId,
      rootId: `note:${noteId}`,
      verdict: "possible",
      why: "From a Post-it on a visual note",
      context: { note: { noteId, pinId: pin.id }, fingerprint },
    });
  }

  async function capture(id: number) {
    if (capturing.has(id)) {
      revisit.add(id);
      return;
    }
    capturing.add(id);
    try {
      await consider(id);
    } finally {
      capturing.delete(id);
      if (revisit.delete(id)) quietly(capture(id));
    }
  }

  const observer: IdeaObserver = {
    changed({ occurrenceId }) {
      if (considering.has(occurrenceId)) return;
      const timer = setTimeout(() => {
        considering.delete(occurrenceId);
        quietly(capture(occurrenceId));
      }, CONSIDER_MS);
      timer.unref?.();
      considering.set(occurrenceId, timer);
    },
    settled({ occurrenceId }) {
      clearTimeout(considering.get(occurrenceId));
      considering.delete(occurrenceId);
      quietly(capture(occurrenceId));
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
    ideas,
    editIdea,
    build,
    considerNote,
    again,
    progress: (pocId: number) => progress.get(pocId),

    /** Makes a new version. The one on screen stays until it is ready. */
    async change(
      pocId: number,
      request: string | undefined,
      lines: PocReference[] = [],
      revision?: string,
    ) {
      const poc = await pocs.get(pocId);
      if (!poc) throw new WorkshopError(404, "No such prototype");
      const account = await approval(
        poc.occurrenceId,
        poc.versions[0]?.pins[0]?.noteId ?? poc.draft?.pins[0]?.noteId,
      );
      let input: Job["input"];
      if (!request && poc.occurrenceId !== null && poc.ideas.length) {
        const id = poc.occurrenceId;
        input = await withIdea(id, poc.ideas[0], revision, (card) => {
          if (card.pocId !== pocId || !card.changes.length)
            throw new WorkshopError(409, "There are no new changes to build.");
          return freeze(id, card, poc);
        });
      }
      if (isBusy(pocId) || poc.state !== "ready")
        throw new WorkshopError(409, "It is already being changed");
      await pocs.update(pocId, { state: "queued", error: null });
      enqueue({ pocId, occurrenceId: poc.occurrenceId, request, lines, account, input });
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
        await pocs.update(pocId, {
          state: "ready",
          error: null,
          ...(version.snapshot && { moved: false, title: version.snapshot.title }),
        });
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
