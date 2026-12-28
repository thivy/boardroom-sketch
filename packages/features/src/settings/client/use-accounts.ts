import type {
  AccountChoice,
  AccountProblem,
  AccountRef,
  CopilotAccess,
  GitHubAccount,
} from "@app/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { jsonRequest, request } from "@app/features/shared/client/api-request";

export type AccountsView = {
  installed: boolean;
  ignoresEnvironmentToken: boolean;
  accounts: (GitHubAccount & { copilot?: CopilotAccess })[];
  choice: AccountChoice | null;
  current: AccountRef | null;
  problem: { code: AccountProblem; message: string } | null;
};

const KEY = ["accounts"];

/** The accounts in the GitHub CLI. While nothing works yet it keeps looking, so signing in is noticed by itself. */
export function useAccounts() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => request<AccountsView>("/api/accounts"),
    staleTime: 30_000,
    refetchInterval: (query) => {
      const view = query.state.data;
      if (!view) return false;
      return view.accounts.length === 0 || view.problem?.code === "expired" ? 5_000 : 60_000;
    },
  });
}

export function useAccountActions() {
  const queryClient = useQueryClient();
  const update = (view: AccountsView) => {
    queryClient.setQueryData(KEY, view);
    // Chats belong to an account, so another one starts its own.
    void queryClient.invalidateQueries({ queryKey: ["chat"] });
    void queryClient.invalidateQueries({ queryKey: ["agent-models"] });
  };
  const choose = useMutation({
    mutationFn: (choice: AccountChoice) =>
      request<AccountsView>("/api/accounts", jsonRequest("PUT", choice)),
    onSuccess: update,
  });
  const check = useMutation({
    mutationKey: ["accounts", "check"],
    mutationFn: (again: boolean) =>
      request<AccountsView>("/api/accounts", jsonRequest("POST", { again })),
    onSuccess: (view) => queryClient.setQueryData(KEY, view),
  });
  return { choose, check };
}
