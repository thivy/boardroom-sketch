import type { ActiveRecording, Occurrence } from "@app/contracts";
import { toast } from "@app/ui/components/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, jsonRequest, request } from "../../shared/client/api-request";

const itemUrl = (id: number) => `/api/meetings/item?id=${id}`;

/** Changes to a meeting as a whole: its name, how private it is, its recordings, and whether it stays. */
export function useMeetingActions(occurrence: Occurrence) {
  const queryClient = useQueryClient();
  const { id } = occurrence;
  const refresh = () =>
    Promise.all(
      [
        ["meetings"],
        ["library"],
        ["series"],
        ["graph"],
        ["pocs"],
        ["workspaces"],
        ["visual-notes"],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );

  const update = useMutation({
    mutationFn: (changes: { title?: string; confidential?: boolean }) =>
      request<Occurrence>(itemUrl(id), jsonRequest("PATCH", changes)),
    onSuccess: refresh,
  });

  const arrange = useMutation({
    mutationFn: (change: { action: "split"; sessionId: number } | { action: "join" }) =>
      request<{ id: number }>("/api/meetings", jsonRequest("POST", { id, ...change })),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: () => request<{ undoMs: number }>(itemUrl(id), { method: "DELETE" }),
    onSuccess: () => {
      // Not waited for: the page being left would ask for a meeting that is gone.
      void refresh();
      toast(`“${occurrence.title}” is deleted`, {
        description: "It can be brought back for an hour.",
        duration: 15_000,
        action: {
          label: "Undo",
          onAction: async () => {
            await request("/api/meetings", jsonRequest("POST", { id, action: "restore" }));
            await refresh();
          },
        },
      });
    },
  });

  /** Goes on recording on the same page. */
  const resume = useMutation({
    mutationFn: () =>
      occurrence.kind === "thought"
        ? request<ActiveRecording>(
            "/api/captions/say",
            jsonRequest("POST", { meetingId: occurrence.meetingId }),
          )
        : request<ActiveRecording>(
            "/api/captions/recordings",
            jsonRequest("POST", { meetingId: occurrence.meetingId }),
          ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["captions"] });
      await refresh();
    },
  });

  return { update, arrange, remove, resume };
}

/** The meeting is not open in Teams, or Teams is not connected: only its own page can help with that. */
export const needsTeams = (error: unknown) => error instanceof ApiError && error.status >= 400;
