import type { NoteChanges, NoteImage, VisualNote } from "@app/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { jsonRequest, request } from "@app/features/shared/client/api-request";

export type OpenNote = (
  id: string,
  pin?: string,
  photo?: string,
) => ReactElement<Record<string, unknown>>;
export type SaveNote = (changes: NoteChanges, account?: string) => Promise<void>;
export const imageUrl = (id: string, thumb = false) =>
  `/api/visual-notes/image?id=${encodeURIComponent(id)}${thumb ? "&thumb=1" : ""}`;
const key = ["visual-notes"];
const url = "/api/visual-notes";

export function useNotes(enabled = true) {
  return useQuery({
    enabled,
    queryKey: key,
    queryFn: ({ signal }) => request<VisualNote[]>(url, { signal }),
    staleTime: 0,
    refetchInterval: (query) =>
      query.state.data?.some((note) => note.photos.some((p) => p.analysis === "running"))
        ? 2000
        : false,
  });
}

export function useWriteNote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      note,
      images = [],
      account,
    }: {
      note: VisualNote;
      images?: NoteImage[];
      account?: string;
    }) => request<VisualNote>(url, jsonRequest("POST", { note, images, account })),
    gcTime: 0,
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<VisualNote[]>(key, (notes) =>
        notes?.some((n) => n.id === saved.id)
          ? notes.map((n) => (n.id === saved.id ? saved : n))
          : [saved, ...(notes ?? [])],
      );
      await client.invalidateQueries({ queryKey: key });
    },
  });
}

export function useDeleteNote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(url, jsonRequest("DELETE", { id })),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      await client.invalidateQueries({ queryKey: ["pocs"] });
    },
  });
}
