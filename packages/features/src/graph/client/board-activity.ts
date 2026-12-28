import { AGENT_ROLES, type BoardEntry, type BoardRole, type BoardSnapshot } from "@app/contracts";
import {
  AlertCircleIcon,
  GavelIcon,
  LayersIcon,
  LightbulbIcon,
  LinkIcon,
  ListChecksIcon,
  MessageCircleQuestionIcon,
  NetworkIcon,
  ScanIcon,
  ScrollTextIcon,
  SearchIcon,
} from "@app/ui/components/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { graphKey } from "@app/features/graph/client/use-graph";

export const lanes = [
  "Triaged items",
  "Theme candidates",
  "Topics",
  "Discoveries",
  "Outputs",
] as const;
export const roles = {
  triage: [AGENT_ROLES.triage[0], ScanIcon, "Checking recent turns", "Triaged items"],
  extract: [
    AGENT_ROLES.extract[0],
    SearchIcon,
    "Looking for decisions and actions",
    "Triaged items",
  ],
  theme: [
    AGENT_ROLES.findThemes[0],
    LayersIcon,
    "Looking for themes in recent turns",
    "Triaged items",
  ],
  topic: ["Topic", NetworkIcon, "Matching themes to topics", "Theme candidates"],
  action: ["Action", ListChecksIcon, "Looking for commitments", "Topics"],
  decision: ["Decision", GavelIcon, "Checking what was agreed", "Topics"],
  question: ["Question", MessageCircleQuestionIcon, "Finding unanswered questions", "Topics"],
  risk: ["Risk", AlertCircleIcon, "Checking for risks and constraints", "Topics"],
  idea: ["Idea", LightbulbIcon, "Finding suggestions", "Topics"],
  connect: [AGENT_ROLES.connect[0], LinkIcon, "Linking related topics", "Discoveries"],
  wrap_up: [AGENT_ROLES.wrapUp[0], ScrollTextIcon, "Reviewing the conversation", "Outputs"],
} as const satisfies Record<
  BoardRole,
  readonly [string, typeof ScanIcon, string, (typeof lanes)[number]]
>;

export function summarize(entries: BoardEntry[]) {
  const groups = Map.groupBy(entries, (entry) => entry.state);
  const running = groups.get("running") ?? [];
  return {
    working: running.length,
    queued: groups.get("queued")?.length ?? 0,
    completed: groups.get("completed")?.length ?? 0,
    failed: groups.get("failed") ?? [],
    active: Map.groupBy(running, (entry) => entry.role),
    byRole: Map.groupBy(entries, (entry) => entry.role),
  };
}
export type Summary = ReturnType<typeof summarize>;

type Snapshot = BoardSnapshot & { discovery?: { at: number; count: number; id: number } };

export function discoveries(before: Snapshot | undefined, next: BoardSnapshot) {
  if (!before || before.graphId !== next.graphId || next.now - before.now > 10_000) return;
  const known = new Set(
    before.entries.filter((entry) => entry.accepted > 0).map((entry) => entry.id),
  );
  let discovery =
    before.discovery && next.now - before.discovery.at < 5_000 ? before.discovery : undefined;
  for (const entry of next.entries) {
    if (entry.state !== "completed" || !entry.accepted || known.has(entry.id)) continue;
    discovery = { at: next.now, count: (discovery?.count ?? 0) + entry.accepted, id: entry.id };
  }
  return discovery;
}

const url = (id: number) => `/api/agent-board?occurrence=${id}`;

export function useBoard(occurrenceId: number, graphId: number | undefined, live: boolean) {
  const client = useQueryClient();
  const queryKey = ["agent-board", occurrenceId, graphId];
  return useQuery({
    queryKey,
    gcTime: 0,
    retry: false,
    networkMode: "always",
    queryFn: async ({ signal }): Promise<Snapshot> => {
      const snapshot = await request<BoardSnapshot>(url(occurrenceId), { signal });
      const before = client.getQueryData<Snapshot>(queryKey);
      if (snapshot.graphId !== graphId && graphId !== undefined)
        void client.invalidateQueries({ queryKey: graphKey(occurrenceId) });
      const discovery = discoveries(before, snapshot);
      if (discovery && discovery.at !== before?.discovery?.at && !live)
        void client.invalidateQueries({ queryKey: graphKey(occurrenceId) });
      return { ...snapshot, discovery };
    },
    refetchInterval: ({ state }) =>
      live ||
      state.error ||
      state.data?.entries.some((item) => item.state === "running" || item.state === "queued")
        ? 1_500
        : 8_000,
  });
}

export function useRetry(occurrenceId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => request(url(occurrenceId), jsonRequest("POST", { id })),
    onSettled: () => client.invalidateQueries({ queryKey: ["agent-board", occurrenceId] }),
  });
}
