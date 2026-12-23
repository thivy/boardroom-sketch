import {
  captionKey,
  headlineOf,
  isInInk,
  outcomeOf,
  type Echo,
  type GraphBuildStatus,
  type GraphMoment,
  type GraphNode,
  type GraphQuote,
  type GraphVersion,
  type LeftOpen,
  type LiveGraphStatus,
  type MeetingGraph,
  type Outcome,
  type Theme,
} from "@app/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@app/ui/components/toast";
import { jsonRequest, request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { setMeaning } from "../../shared/client/meeting-focus";

export type GraphView = {
  occurrenceId: number;
  version: GraphVersion | null;
  versions: GraphVersion[];
  graph: MeetingGraph | null;
  quotes: GraphQuote[];
  moments: GraphMoment[];
  live: LiveGraphStatus;
  build: GraphBuildStatus;
  /** How many things are unfinished. */
  pencil: number;
};

const LIVE_POLL_MS = 1_500;
const MOMENT_MS = 7_000;

export const graphKey = (occurrenceId: number) => ["graph", occurrenceId];

/** What just happened in the graph, for the one line that says so out loud. */
const news = createStore(
  { latest: undefined as { text: string; at: number; outcome: Outcome } | undefined },
  {
    whileUsed: ({ get, set }) => {
      const timer = setInterval(() => {
        const { latest } = get();
        if (latest && Date.now() - latest.at > MOMENT_MS) set({ latest: undefined });
      }, 1_000);
      return () => clearInterval(timer);
    },
  },
);
export const useLatestNews = () => news.useStore((state) => state.latest);

const WEIGHT: Record<Outcome, number> = { agreed: 3, contested: 2, open: 1, dropped: 0 };

/** What each line led to; a line behind several items takes on the firmest of them. */
export function meaningOf(nodes: readonly GraphNode[], quotes: readonly GraphQuote[]) {
  const outcomes = new Map(
    nodes
      .filter((node) => node.type !== "topic" && node.type !== "entity")
      .map((node) => [node.id, outcomeOf(node.status)]),
  );
  const meaning = new Map<string, Outcome>();
  for (const quote of quotes) {
    const outcome = outcomes.get(quote.nodeId);
    if (!outcome) continue;
    const line = captionKey(quote.sessionId, quote.captionId);
    const known = meaning.get(line);
    if (known === undefined || WEIGHT[outcome] > WEIGHT[known]) meaning.set(line, outcome);
  }
  return meaning;
}

const linesOf = (quotes: readonly GraphQuote[]) =>
  new Map(
    [...Map.groupBy(quotes, (quote) => quote.nodeId)].map(([nodeId, own]) => [
      nodeId,
      new Set(own.map((quote) => captionKey(quote.sessionId, quote.captionId))),
    ]),
  );

function announce(before: GraphView | undefined, next: GraphView) {
  if (!before?.graph || !next.graph || before.version?.id !== next.version?.id) return;
  const old = new Map(before.graph.nodes.map((node) => [node.id, node]));
  for (const node of next.graph.nodes) {
    const was = old.get(node.id);
    if (isInInk(node) && !(was && isInInk(was))) {
      const owner = node.people.find((person) => person.role === "owner")?.speaker;
      const text =
        node.type === "action" && owner ? `${owner}: ${node.title}` : `Decided: ${node.title}`;
      news.set({ latest: { text, at: Date.now(), outcome: "agreed" } });
      return;
    }
    if (was && outcomeOf(node.status) === "contested" && outcomeOf(was.status) !== "contested") {
      const text = `People disagree about “${node.title}”`;
      news.set({ latest: { text, at: Date.now(), outcome: "contested" } });
      return;
    }
  }
}

/** The graph of an occurrence and how the work on it is going. It keeps looking while anything is changing. */
export function useGraph(occurrenceId: number, recording: boolean, versionId?: number) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: [...graphKey(occurrenceId), versionId ?? "current"],
    queryFn: async () => {
      const key = [...graphKey(occurrenceId), versionId ?? "current"];
      const found = await request<Omit<GraphView, "pencil">>(
        `/api/graph?occurrence=${occurrenceId}${versionId ? `&version=${versionId}` : ""}`,
      );
      const view = { ...found, pencil: headlineOf(found.graph?.nodes ?? []).pencil };
      announce(queryClient.getQueryData<GraphView>(key), view);
      setMeaning(meaningOf(view.graph?.nodes ?? [], view.quotes), linesOf(view.quotes));
      return view;
    },
    staleTime: 0,
    refetchInterval: (query) => {
      const view = query.state.data;
      // The last turns and the closing review come after the recording is over.
      const busy = view?.build.state === "running" || (view && view.live.state !== "off");
      return recording || busy ? LIVE_POLL_MS : false;
    },
  });
}

// ---- editing ----

export type Edit =
  | { action: "ink"; nodeId: string; owner?: { speakerId: string; speaker: string } }
  | {
      action: "correct";
      nodeId: string;
      title?: string;
      status?: string;
      topicId?: string | null;
      newTopic?: string;
      due?: string;
      owner?: { speakerId: string; speaker: string } | null;
    }
  | { action: "remove"; nodeId: string }
  | { action: "undo"; opIds: number[] };

type EditResult = { opIds: number[]; node: GraphNode | null };

const DONE: Record<Edit["action"], string> = {
  ink: "In ink",
  correct: "Corrected",
  remove: "Removed",
  undo: "Undone",
};

/** A person's change. It is theirs for good: rebuilding the graph keeps it, and it can be undone. */
export function useEdit(occurrenceId: number) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: graphKey(occurrenceId) }),
      queryClient.invalidateQueries({ queryKey: ["library"] }),
      queryClient.invalidateQueries({ queryKey: ["pocs"] }),
    ]);
  const send = (edit: Edit) => request<EditResult>("/api/graph/edit", jsonRequest("POST", edit));

  return useMutation({
    mutationKey: ["graph", "edit"],
    mutationFn: send,
    onSuccess: async (result, edit) => {
      await refresh();
      if (edit.action === "undo") return;
      toast(DONE[edit.action], {
        description: result.node?.title,
        action: {
          label: "Undo",
          onAction: async () => {
            await send({ action: "undo", opIds: result.opIds });
            await refresh();
          },
        },
      });
    },
  });
}

// ---- building ----

export function useBuild(occurrenceId: number) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: graphKey(occurrenceId) });
  const start = useMutation({
    mutationKey: ["graph", "build", occurrenceId],
    mutationFn: () =>
      request<GraphBuildStatus>("/api/graph/build", jsonRequest("POST", { occurrenceId })),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => request(`/api/graph/build?occurrence=${occurrenceId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const useVersion = useMutation({
    mutationFn: (graphId: number) =>
      request<GraphVersion>("/api/graph", jsonRequest("PUT", { graphId })),
    onSuccess: refresh,
  });
  return { start, cancel, useVersion };
}

// ---- the live switch ----

export type LiveChoice = { enabled: boolean; consented: boolean };
const LIVE_KEY = ["graph-live"];

export function useLiveChoice() {
  return useQuery({
    queryKey: LIVE_KEY,
    queryFn: () => request<LiveChoice>("/api/graph/live"),
  });
}

export function useSetLive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (next: { enabled: boolean; consent?: boolean }) =>
      request<LiveChoice>("/api/graph/live", jsonRequest("PUT", next)),
    onSuccess: async (data) => {
      queryClient.setQueryData(LIVE_KEY, data);
      await queryClient.invalidateQueries({ queryKey: ["graph"] });
    },
  });
}

// ---- the series ----

export type SeriesView = {
  meetingId: string;
  occurrences: { id: number; title: string; startedAt: number; endedAt: number | null }[];
  echoes: Echo[];
  themes: Theme[];
  leftOpen: LeftOpen | null;
};

export function useSeries(occurrenceId: number, recording: boolean) {
  return useQuery({
    queryKey: ["series", occurrenceId],
    queryFn: () => request<SeriesView>(`/api/graph/series?occurrence=${occurrenceId}`),
    refetchInterval: recording ? 10_000 : false,
  });
}

export function useUnrelated(occurrenceId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pair: { meetingId: string; a: string; b: string }) =>
      request("/api/graph/series", jsonRequest("POST", pair)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["series", occurrenceId] }),
  });
}

const LATE_MS = 60_000;

/**
 * When the live graph was turned on part way through, the moment it began. The part before has not been
 * read; reading the whole meeting again covers it.
 */
export function understoodFrom(
  view: GraphView | undefined,
  occurrence: { startedAt: number; endedAt: number | null } | undefined,
): number | undefined {
  const began = view?.version?.createdAt;
  if (!began || !occurrence || began - occurrence.startedAt < LATE_MS) return undefined;
  return occurrence.endedAt === null || began < occurrence.endedAt ? began : undefined;
}

export const headline = (nodes: readonly GraphNode[] | undefined) => headlineOf(nodes ?? []);
