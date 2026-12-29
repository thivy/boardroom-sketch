import type { Poc, PocBrief, PocProgress, PocReference, PocIdea, PocVersion } from "@app/contracts";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, jsonRequest, request } from "@app/features/shared/client/api-request";
import { askForAccount } from "@app/features/shared/client/account-need";

export type PocView = Poc & { progress: PocProgress | null };

export type PocList = {
  pocs: PocView[];
  ideas: PocIdea[];
  capturing: boolean;
};

export type BehindPoc = {
  brief: PocBrief | null;
  pins: (PocVersion["pins"][number] & { label: string | null; lost: boolean })[];
  quotes: (PocReference & { speakerId: string; speaker: string; text: string; saidAt: number })[];
};

export function hasNote(poc: Poc) {
  return !!poc.draft || poc.versions.some((version) => version.pins.length > 0);
}

const SETTLED: ReadonlySet<Poc["state"]> = new Set(["ready", "failed", "cancelled"]);
export const isWorking = (poc: Pick<Poc, "state">) => !SETTLED.has(poc.state);
export const canOpenPoc = (poc: Poc) =>
  isWorking(poc) || poc.versions.some((version) => version.state === "ready");

/** Versions people can open; the newest first. */
export const readyVersions = (poc: Poc): PocVersion[] =>
  poc.versions.filter((version) => version.state === "ready");

const every = (list: PocList | undefined, resting: number) =>
  list?.pocs.some(isWorking) ? 1_500 : resting;

/** The prototypes of one meeting. */
export function usePocs(occurrenceId: number | undefined, recording: boolean, panelOpen = false) {
  return useQuery({
    queryKey: ["pocs", occurrenceId],
    queryFn:
      occurrenceId === undefined
        ? skipToken
        : () => request<PocList>(`/api/pocs?occurrence=${occurrenceId}`),
    refetchInterval: (query) =>
      every(query.state.data, panelOpen ? 2_000 : recording ? 5_000 : 20_000),
  });
}

/** Every prototype there is. The app looks regularly, because one can be built from any meeting. */
export function useAllPocs(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["pocs", "all"],
    queryFn: () => request<PocList>("/api/pocs"),
    refetchInterval: (query) => every(query.state.data, 10_000),
  });
}

export type PocAction =
  | { action: "change"; request: string; lines?: PocReference[] }
  | { action: "update"; revision: string }
  | { action: "retry" | "cancel" };

type BuildIdea = { occurrenceId: number; rootId: string; revision?: string };
type EditIdea = Required<BuildIdea> &
  (
    | { action: "editIdea"; title: string; notes: string }
    | { action: "linkIdea"; target: string }
    | { action: "dismissIdea" }
  );

export function usePocActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["pocs"] });
  const build = useMutation({
    mutationKey: ["pocs", "build"],
    mutationFn: (idea: BuildIdea) => request<Poc>("/api/pocs", jsonRequest("POST", idea)),
    onSuccess: refresh,
  });
  const edit = useMutation({
    mutationFn: (idea: EditIdea) => request("/api/pocs", jsonRequest("PATCH", idea)),
    onSuccess: refresh,
  });
  const act = useMutation({
    mutationFn: ({ id, ...action }: { id: number } & PocAction) =>
      request<Poc>("/api/pocs", jsonRequest("PATCH", { id, ...action })),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: number) => request(`/api/pocs?id=${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  return { build, act, remove, edit };
}

/** Builds one idea, asking for an account first when there is none. */
export function useBuildPoc(onBuilt?: (poc: Poc) => void) {
  const { build } = usePocActions();
  const start = (idea: BuildIdea) =>
    build.mutate(idea, {
      onSuccess: onBuilt,
      onError: (error) => {
        if (error instanceof ApiError && error.code === "account") askForAccount(() => start(idea));
      },
    });
  return { start, pending: build.isPending, error: build.error };
}

/** The words and the guesses a prototype was made from. */
export function useBehind(id: number | undefined, versionId: number | undefined) {
  return useQuery({
    queryKey: ["pocs", "behind", id, versionId],
    queryFn: () =>
      request<BehindPoc>(`/api/pocs/behind?id=${id}${versionId ? `&version=${versionId}` : ""}`),
    enabled: id !== undefined,
  });
}
