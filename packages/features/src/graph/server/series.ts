import type {
  IdeaObserver,
  PipelineLog,
  SeriesNode,
  SeriesStore,
  StructuredModel,
  TranscriptStore,
} from "@app/contracts";
import { createAliases } from "./context";

const TIMEOUT_MS = 90_000;
/** Topics of earlier meetings compared at once; older ones have had their chance. */
const MAX_PAST_TOPICS = 60;
const MIN_TOPICS_FOR_THEMES = 4;

const MATCH_INSTRUCTIONS = `You compare topics from meetings in one series. Two topics match when they are the same subject, so that somebody discussing one now would want to be reminded of what was said about the other. "Budget" and "Marketing spend cap" match. "Launch date" and "Launch party" do not. When unsure, leave the pair out. Answer with JSON only.`;

const MATCH_SCHEMA = {
  type: "object",
  properties: {
    matches: {
      type: "array",
      items: {
        type: "object",
        properties: { now: { type: "string" }, before: { type: "string" } },
        required: ["now", "before"],
        additionalProperties: false,
      },
    },
  },
  required: ["matches"],
  additionalProperties: false,
};

const THEME_INSTRUCTIONS = `You look at the topics of a series of meetings and name the concerns that keep coming back under different names, such as "Delivery risk" or "Who decides". A theme joins at least two topics, from at least two meetings where possible, and is something the people themselves would recognise. It is not a category ("Planning", "Discussion") and never a judgement of a person. For each, give the labels of the topics that belong, such as "n3", and one plain sentence saying why. Up to four themes; none is a good answer. Answer with JSON only.`;

const THEME_SCHEMA = {
  type: "object",
  properties: {
    themes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          reason: { type: "string" },
          topics: { type: "array", items: { type: "string" } },
        },
        required: ["title", "reason", "topics"],
        additionalProperties: false,
      },
    },
  },
  required: ["themes"],
  additionalProperties: false,
};

const day = (at: number) =>
  new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const plain = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export type SeriesKeeperOptions = {
  series: SeriesStore;
  transcripts: TranscriptStore;
  log: PipelineLog;
  openModel: () => Promise<StructuredModel>;
};

/**
 * Compares the occurrences of a series. When a topic appears it looks for the same subject in earlier
 * meetings, so an old decision can show through the page; when a meeting is over it looks for themes.
 */
export function createSeriesKeeper({ series, transcripts, log, openModel }: SeriesKeeperOptions) {
  /** Topics already compared in this run of the server, whether or not anything matched. */
  const compared = new Set<string>();
  const busy = new Map<string, Promise<void>>();

  async function matchTopics(meetingId: string, occurrenceId: number) {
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

    const aliases = createAliases();
    const model = await openModel();
    const answer = await model.complete(
      {
        instructions: MATCH_INSTRUCTIONS,
        prompt: [
          "Topics now:",
          ...fresh.map((topic) => `${aliases.of(topic.rootId)} ${topic.title}`),
          "",
          "Topics before:",
          ...before.map(
            (topic) => `${aliases.of(topic.rootId)} ${topic.title} (${day(topic.startedAt)})`,
          ),
        ].join("\n"),
        schema: MATCH_SCHEMA,
        effort: "low",
      },
      AbortSignal.timeout(TIMEOUT_MS),
    );
    const matches = (answer.value as { matches?: { now?: string; before?: string }[] }).matches;
    for (const match of matches ?? []) {
      const now = aliases.resolve(match.now ?? "");
      const then = aliases.resolve(match.before ?? "");
      const valid =
        fresh.some((topic) => topic.rootId === now) &&
        before.some((topic) => topic.rootId === then);
      if (valid && !settled.has(`${now}|${then}`)) await series.linkTopics(meetingId, now!, then!);
    }
  }

  async function findThemes(meetingId: string) {
    const topics = (await series.nodes(meetingId)).filter((node) => node.type === "topic");
    const meetings = new Set(topics.map((topic) => topic.occurrenceId));
    if (topics.length < MIN_TOPICS_FOR_THEMES || meetings.size < 2) return;

    const aliases = createAliases();
    const model = await openModel();
    const answer = await model.complete(
      {
        instructions: THEME_INSTRUCTIONS,
        prompt: [
          "Topics, with the day of the meeting each came up in:",
          ...topics.map(
            (topic) => `${aliases.of(topic.rootId)} ${topic.title} (${day(topic.startedAt)})`,
          ),
        ].join("\n"),
        schema: THEME_SCHEMA,
      },
      AbortSignal.timeout(TIMEOUT_MS),
    );
    const themes = (
      answer.value as { themes?: { title?: string; reason?: string; topics?: string[] }[] }
    ).themes;
    // It is asked for labels, but now and then answers with the titles; one title can be several topics.
    const rootsOf = (name: string) => {
      const root = aliases.resolve(name);
      return root !== undefined
        ? [root]
        : topics.filter((topic) => plain(topic.title) === plain(name)).map((topic) => topic.rootId);
    };
    await series.replaceThemes(
      meetingId,
      (themes ?? []).flatMap(({ title, reason, topics: names }) => {
        const roots = [...new Set((names ?? []).flatMap(rootsOf))];
        return title?.trim() && reason?.trim() && roots.length >= 2
          ? [{ title: title.trim(), reason: reason.trim(), topicRoots: roots }]
          : [];
      }),
    );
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
        await matchTopics(meetingId, occurrenceId);
        await findThemes(meetingId);
      });
    },
  };
  return observer;
}
