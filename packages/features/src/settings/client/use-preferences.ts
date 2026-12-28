import type { AppSettings } from "@app/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { jsonRequest, request } from "@app/features/shared/client/api-request";

export type Preferences = Pick<AppSettings, "autoPocs" | "me" | "signature">;

const KEY = ["preferences"];

export function usePreferences() {
  return useQuery({ queryKey: KEY, queryFn: () => request<Preferences>("/api/preferences") });
}

export function useUpdatePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: Partial<Preferences>) =>
      request<Preferences>("/api/preferences", jsonRequest("PATCH", changes)),
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data);
      void queryClient.invalidateQueries({ queryKey: ["pocs"] });
    },
  });
}
