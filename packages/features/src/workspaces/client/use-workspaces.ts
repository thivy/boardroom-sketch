import type { Workspace } from "@app/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { jsonRequest, request } from "../../shared/client/api-request";

export const WORKSPACES_KEY = ["workspaces"];
export const workspaceKey = (id: number) => ["workspaces", id];

export function useWorkspaces() {
  return useQuery({
    queryKey: WORKSPACES_KEY,
    queryFn: () => request<Workspace[]>("/api/workspaces"),
    refetchOnMount: "always",
  });
}

export function useCreateWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title?: string) =>
      request<Workspace>("/api/workspaces", jsonRequest("POST", title ? { title } : {})),
    onSuccess: async (workspace) => {
      queryClient.setQueryData(workspaceKey(workspace.id), workspace);
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY, exact: true });
    },
  });
}

/** Puts a meeting in a workspace, or takes it out. The meeting itself stays either way. */
export function usePlaceMeeting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      occurrenceId,
      inside,
    }: {
      id: number;
      occurrenceId: number;
      inside: boolean;
    }) =>
      inside
        ? request<Workspace>("/api/workspaces/meetings", jsonRequest("POST", { id, occurrenceId }))
        : request<Workspace>(`/api/workspaces/meetings?id=${id}&occurrence=${occurrenceId}`, {
            method: "DELETE",
          }),
    onSuccess: async (workspace) => {
      queryClient.setQueryData(workspaceKey(workspace.id), workspace);
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY, exact: true });
    },
  });
}
