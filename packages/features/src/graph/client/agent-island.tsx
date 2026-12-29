"use client";

import { AGENT_ROLES, type BoardActivity, type BoardRole } from "@app/contracts";
import { ChevronDownIcon } from "@app/ui/components/icons";
import { MotionCount } from "@app/ui/components/motion";
import { Popover, PopoverContent, PopoverTrigger } from "@app/ui/components/popover";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { graphKey } from "@app/features/graph/client/use-graph";
import { request } from "@app/features/shared/client/api-request";

const names: Record<BoardRole, string> = {
  triage: AGENT_ROLES.triage[0],
  extract: AGENT_ROLES.extract[0],
  theme: AGENT_ROLES.findThemes[0],
  topic: "Topic",
  action: "Action",
  decision: "Decision",
  question: "Question",
  risk: "Risk",
  idea: "Idea",
  connect: AGENT_ROLES.connect[0],
  wrap_up: AGENT_ROLES.wrapUp[0],
};

export function AgentIsland({
  occurrenceId,
  graphId,
  live,
  collecting,
}: {
  occurrenceId: number;
  graphId?: number;
  live: boolean;
  collecting: boolean;
}) {
  const client = useQueryClient();
  const queryKey = ["agent-board", occurrenceId, graphId];
  const { data, isError } = useQuery({
    queryKey,
    gcTime: 0,
    retry: false,
    networkMode: "always",
    queryFn: async ({ signal }) => {
      const next = await request<BoardActivity>(
        `/api/agent-board?occurrence=${occurrenceId}&view=activity`,
        { signal },
      );
      const before = client.getQueryData<BoardActivity>(queryKey);
      if (
        (graphId !== undefined && next.graphId !== graphId) ||
        (!live && before && before.accepted !== next.accepted)
      ) {
        void client.invalidateQueries({ queryKey: graphKey(occurrenceId) });
      }
      return next;
    },
    refetchInterval: ({ state }) => (live || state.error || state.data?.pending ? 1500 : 8000),
  });

  if (isError)
    return (
      <span role="status" className="text-xs text-muted-foreground">
        Activity unavailable
      </span>
    );
  if (!data) return null;
  const active = (Object.keys(names) as BoardRole[]).filter((role) => data.active[role]);
  const total = Object.values(data.active).reduce((sum, count) => sum + count, 0);
  if (!total)
    return (
      <span role="status" className="text-xs text-muted-foreground">
        {collecting ? "Collecting speech" : "Agent activity · 0"}
      </span>
    );
  return (
    <Popover key={`${occurrenceId}:${data.graphId}`}>
      <PopoverTrigger
        aria-label={`Agent activity, ${total} active`}
        className="max-w-full gap-2 rounded-full border-0 bg-secondary px-3 text-xs tabular-nums transition-colors hover:bg-control-hover data-open:bg-control-hover"
      >
        <span className="truncate">
          {active.length === 1 ? names[active[0]] : "Agent activity"}
        </span>
        <MotionCount value={total} />
        <ChevronDownIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent aria-label="Active agents" className="w-56" contentClassName="p-3">
        <ul className="grid gap-2 text-sm">
          {active.map((role) => (
            <li key={role} className="flex items-center justify-between gap-3">
              <span>{names[role]}</span>
              <span className="font-semibold tabular-nums">{data.active[role]}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
