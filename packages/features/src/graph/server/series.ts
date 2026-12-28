import type { OpenAgents } from "@app/agents";
import { accountKey, type ActiveAccount } from "@app/contracts";
import { accountProblem } from "@app/features/shared/server/account-problem";
import {
  errorMessage,
  idParam,
  json,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";
import type {
  IdeaObserver,
  PipelineLog,
  SeriesNode,
  SeriesStore,
  TranscriptStore,
} from "@app/contracts";

/** Topics of earlier meetings compared at once; older ones have had their chance. */
const MAX_PAST_TOPICS = 60;
const MIN_TOPICS_FOR_THEMES = 4;

async function proposeThemes(
  topics: SeriesNode[],
  agents: Awaited<ReturnType<SeriesKeeperOptions["openAgents"]>>,
  signal?: AbortSignal,
) {
  const answer = await agents.findThemes({ topics }, signal);
  const { aliases } = answer.context;
  const rootsOf = (name: string) => {
    const root = aliases.resolve(name);
    return root !== undefined
      ? [root]
      : topics.filter((topic) => plain(topic.title) === plain(name)).map((topic) => topic.rootId);
  };
  const themes = answer.value.themes.flatMap(({ title, reason, topics: names }) => {
    const roots = [...new Set(names.flatMap(rootsOf))];
    return title.trim() && reason.trim() && roots.length >= 2
      ? [{ title: title.trim(), reason: reason.trim(), topicRoots: roots }]
      : [];
  });
  return { themes, modelUse: answer.modelUse };
}

export function createThemeReview(
  { series, transcripts, openAgents }: SeriesKeeperOptions,
  active: ActiveAccount,
) {
  const reviews = new Map<
    string,
    {
      meetingId: string;
      account: string;
      expires: number;
      previous: string;
      topics: string;
      proposal: Awaited<ReturnType<typeof proposeThemes>>;
    }
  >();
  return async (request: Request) => {
    const rejected = rejectNonJson(request);
    if (rejected) return rejected;
    const occurrenceId = idParam(request, "occurrence");
    if (!occurrenceId) return json({ error: "Missing meeting" }, 400);
    const found = await transcripts.getOccurrence(occurrenceId);
    if (!found) return json({ error: "No such meeting" }, 404);
    const { meetingId } = found.occurrence;
    const occurrences = await transcripts.listOccurrences({ meetingId });
    if (
      occurrences.some((o) => o.endedAt === null) ||
      (await transcripts.hasLegacyRestriction({ meetingId }))
    )
      return json(
        {
          error:
            "Review is unavailable while the series contains a live meeting or a previously restricted item.",
        },
        409,
      );
    const topics = (await series.nodes(meetingId)).filter((n) => n.type === "topic");
    if (
      topics.length < MIN_TOPICS_FOR_THEMES ||
      new Set(topics.map((t) => t.occurrenceId)).size < 2
    )
      return json({ error: "A review needs at least four saved topics across two meetings." }, 409);
    const previous = JSON.stringify(await series.themes(meetingId));
    const { action, token } = await readJson<{ action: string; token: string }>(request);
    for (const [id, item] of reviews) if (item.expires < Date.now()) reviews.delete(id);
    try {
      const account = accountKey(await active.require());
      if (action === "apply" && typeof token === "string") {
        const review = reviews.get(token);
        if (
          !review ||
          !review.proposal.themes.length ||
          review.meetingId !== meetingId ||
          review.account !== account ||
          review.previous !== previous ||
          review.topics !== JSON.stringify(topics)
        )
          return json(
            { error: "The series or account changed, or this review expired. Review again." },
            409,
          );
        reviews.delete(token);
        await series.replaceThemes(meetingId, review.proposal.themes);
        return json({ saved: true });
      }
      if (action !== "preview") return json({ error: "Invalid review action" }, 400);
      const agents = await openAgents(occurrenceId);
      if (accountKey(await active.require()) !== account)
        return json({ error: "Account changed. Review again." }, 409);
      const proposal = await proposeThemes(topics, agents, request.signal);
      const id = crypto.randomUUID();
      if (reviews.size >= 20) reviews.delete(reviews.keys().next().value!);
      if (proposal.themes.length) {
        reviews.set(id, {
          meetingId,
          account,
          expires: Date.now() + 600000,
          previous,
          topics: JSON.stringify(topics),
          proposal,
        });
        setTimeout(() => reviews.delete(id), 600000).unref?.();
      }
      return json({
        token: id,
        modelUse: proposal.modelUse,
        themes: proposal.themes.map(({ title, reason, topicRoots }) => ({
          title,
          reason,
          topics: topics
            .filter((t) => topicRoots.includes(t.rootId))
            .map((t) => ({ title: t.title, startedAt: t.startedAt })),
        })),
      });
    } catch (error) {
      return (
        accountProblem(error) ??
        json({ error: errorMessage(error, "Could not review themes.") }, 502)
      );
    }
  };
}

const plain = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export type SeriesKeeperOptions = {
  series: SeriesStore;
  transcripts: TranscriptStore;
  log: PipelineLog;
  openAgents: OpenAgents<"compareTopics" | "findThemes">;
};

/**
 * Compares the occurrences of a series. When a topic appears it looks for the same subject in earlier
 * meetings, so an old decision can show through the page; when a meeting is over it looks for themes.
 */
export function createSeriesKeeper({ series, transcripts, log, openAgents }: SeriesKeeperOptions) {
  /** Topics already compared in this run of the server, whether or not anything matched. */
  const compared = new Set<string>();
  const busy = new Map<string, Promise<void>>();

  async function matchTopics(
    meetingId: string,
    occurrenceId: number,
    getAgents = () => openAgents(occurrenceId),
  ) {
    const nodes = await series.nodes(meetingId);
    const topics = nodes.filter((node) => node.type === "topic");
    const here = topics.find((topic) => topic.occurrenceId === occurrenceId);
    if (!here) return;
    const before = topics
      .filter((topic) => topic.startedAt < here.startedAt)
      .slice(-MAX_PAST_TOPICS);
    if (before.length === 0) return;

    const known = await series.linkedOrRejected(meetingId);
    const settled = new Set(known.flatMap(({ a, b }) => [`${a}|${b}`, `${b}|${a}`]));
    const fresh: SeriesNode[] = [];
    for (const topic of topics) {
      if (topic.occurrenceId !== occurrenceId || compared.has(topic.rootId)) continue;
      compared.add(topic.rootId);
      // The same words need no model.
      const same = before.findLast((item) => plain(item.title) === plain(topic.title));
      if (same) await series.linkTopics(meetingId, topic.rootId, same.rootId);
      else fresh.push(topic);
    }
    if (fresh.length === 0) return;

    const agents = await getAgents();
    const answer = await agents.compareTopics({ fresh, before });
    const { aliases } = answer.context;
    for (const match of answer.value.matches) {
      const now = aliases.resolve(match.now);
      const then = aliases.resolve(match.before);
      const valid =
        fresh.some((topic) => topic.rootId === now) &&
        before.some((topic) => topic.rootId === then);
      if (valid && !settled.has(`${now}|${then}`)) await series.linkTopics(meetingId, now!, then!);
    }
  }

  async function findThemes(meetingId: string, getAgents: typeof openAgents) {
    const topics = (await series.nodes(meetingId)).filter((node) => node.type === "topic");
    const meetings = new Set(topics.map((topic) => topic.occurrenceId));
    if (topics.length < MIN_TOPICS_FOR_THEMES || meetings.size < 2) return;

    const agents = await getAgents();
    const { themes } = await proposeThemes(topics, agents);
    await series.replaceThemes(meetingId, themes);
  }

  /** One comparison at a time for each series, so two meetings never write over each other. */
  function queue(occurrenceId: number, step: (meetingId: string) => Promise<void>) {
    void (async () => {
      const found = await transcripts.getOccurrence(occurrenceId);
      if (!found) return;
      const { meetingId } = found.occurrence;
      const work = (busy.get(meetingId) ?? Promise.resolve())
        .then(() => step(meetingId))
        .catch((error) =>
          log.record(occurrenceId, "error", {
            step: "series",
            message: error instanceof Error ? error.message : String(error),
          }),
        )
        .catch(() => {});
      busy.set(meetingId, work);
      await work;
    })();
  }

  const observer: IdeaObserver = {
    changed({ occurrenceId }) {
      queue(occurrenceId, (meetingId) => matchTopics(meetingId, occurrenceId));
    },
    settled({ occurrenceId }) {
      queue(occurrenceId, async (meetingId) => {
        let bound: ReturnType<typeof openAgents> | undefined;
        const getAgents = () => (bound ??= openAgents(occurrenceId));
        await matchTopics(meetingId, occurrenceId, getAgents);
        await findThemes(meetingId, getAgents);
      });
    },
  };
  return observer;
}
