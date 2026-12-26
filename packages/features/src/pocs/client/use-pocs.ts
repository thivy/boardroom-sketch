import type {
  Poc,
  PocBrief,
  PocReference,
  PocSuggestion,
  PocVersion,
  VisualNote,
} from "@app/contracts";
import type { Comparison, Fields, NoteOptions } from "../note-idea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, jsonRequest, request } from "../../shared/client/api-request";
import { askForAccount } from "../../shared/client/account-need";

export type PocView = Poc & { progress: { doing: string; written: number } | null };

export type PocList = {
  pocs: PocView[];
  suggestions: PocSuggestion[];
  automatic: { on: boolean; built: number; limit: number };
};

export type BehindPoc = {
  brief: PocBrief | null;
  pins: (PocVersion["pins"][number] & { label: string | null; lost: boolean })[];
  quotes: (PocReference & { speakerId: string; speaker: string; text: string; saidAt: number })[];
};

type NoteAction =
  | { action: "automatic"; on: boolean }
  | { action: "dismiss"; pinId: string; pocId: number }
  | ({ action: "compare"; pocId: number } & Omit<Comparison, "noteId">)
  | ({ action: "build"; pinIds: string[]; pocId?: number; baseId?: number } & Fields);

export function useNotePocs(note: VisualNote) {
  const client = useQueryClient();
  const options = useQuery({
    queryKey: ["pocs", "notes", note.id],
    queryFn: () => request<NoteOptions>(`/api/pocs/notes?noteId=${encodeURIComponent(note.id)}`),
  });
  const submit = useMutation({
    mutationFn: (action: NoteAction) =>
      request(
        "/api/pocs/notes",
        jsonRequest("POST", { noteId: note.id, revision: note.revision, ...action }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["pocs"] }),
  });
  return { options, submit };
}

export function hasNote(poc: Poc) {
  return !!poc.draft || poc.versions.some((version) => version.pins.length > 0);
}

const SETTLED: ReadonlySet<Poc["state"]> = new Set(["ready", "failed", "cancelled"]);
export const isWorking = (poc: Poc) => !SETTLED.has(poc.state);

/** Versions people can open; the newest first. */
export const readyVersions = (poc: Poc): PocVersion[] =>
  poc.versions.filter((version) => version.state === "ready");

const every = (list: PocList | undefined, resting: number) =>
  list?.pocs.some(isWorking) ? 1_500 : resting;

/** The prototypes of one meeting. */
export function usePocs(occurrenceId: number, recording: boolean) {
  return useQuery({
    queryKey: ["pocs", occurrenceId],
    queryFn: () => request<PocList>(`/api/pocs?occurrence=${occurrenceId}`),
    refetchInterval: (query) => every(query.state.data, recording ? 5_000 : 20_000),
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
  | { action: "update" | "retry" | "cancel" };

export function usePocActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["pocs"] });
  const build = useMutation({
    mutationKey: ["pocs", "build"],
    mutationFn: (idea: { occurrenceId: number; rootId: string }) =>
      request<Poc>("/api/pocs", jsonRequest("POST", idea)),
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
  return { build, act, remove };
}

/** Builds one idea, asking for an account first when there is none. */
export function useBuildPoc() {
  const { build } = usePocActions();
  const start = (idea: { occurrenceId: number; rootId: string }) =>
    build.mutate(idea, {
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
