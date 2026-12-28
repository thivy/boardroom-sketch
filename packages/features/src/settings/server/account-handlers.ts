import {
  AccountError,
  accountKey,
  type AccountChoice,
  type AccountProblem,
  type AccountRef,
  type CopilotAccess,
  type GitHubAccount,
  type GitHubAccounts,
  type SettingsStore,
} from "@app/contracts";
import { json, queryParam, readJson, rejectNonJson } from "@app/features/shared/server/http";
import {
  activeInCli,
  type ActiveAccountService,
} from "@app/features/settings/server/active-account";

const ACCESS_MS = 10 * 60_000;

export type AccountsView = {
  installed: boolean;
  /** A token variable is set and is being ignored, because the CLI has accounts of its own. */
  ignoresEnvironmentToken: boolean;
  accounts: (GitHubAccount & { copilot?: CopilotAccess })[];
  choice: AccountChoice | null;
  /** The account in use; null while there is a problem. */
  current: AccountRef | null;
  problem: { code: AccountProblem; message: string } | null;
};

export type AccountServices = {
  gitHub: GitHubAccounts;
  active: ActiveAccountService;
  settings: SettingsStore;
};

/** What was found out about each account, so opening the list does not ask Copilot again. */
const access = new Map<string, { at: number; result: CopilotAccess }>();

async function view({ active, settings }: AccountServices, fresh = false): Promise<AccountsView> {
  const cli = await active.list(fresh);
  const { account: choice } = await settings.get();
  let current: AccountRef | null = null;
  let problem: AccountsView["problem"] = null;
  try {
    current = await active.require();
  } catch (error) {
    if (!(error instanceof AccountError)) throw error;
    problem = { code: error.code, message: error.message };
  }
  return {
    installed: cli.installed,
    ignoresEnvironmentToken:
      cli.environmentToken && cli.accounts.every((account) => account.source === "cli"),
    accounts: cli.accounts.map((account) => ({
      ...account,
      copilot: access.get(accountKey(account))?.result,
    })),
    choice,
    current,
    problem,
  };
}

/** `GET [?fresh=1]`: the accounts in the GitHub CLI and which one is in use. No token is ever in it. */
export async function getAccounts(request: Request, services: AccountServices): Promise<Response> {
  return json(await view(services, queryParam(request, "fresh") !== null));
}

/** `POST {}`: finds out which accounts Copilot works with. */
export async function checkAccounts(
  request: Request,
  services: AccountServices,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { again } = await readJson<{ again: boolean }>(request);
  const { accounts } = await services.active.list(true);
  await Promise.all(
    accounts.map(async (account) => {
      const key = accountKey(account);
      const known = access.get(key);
      if (!again && known?.result.state === "ready" && Date.now() - known.at < ACCESS_MS) return;
      const result: CopilotAccess =
        account.state === "expired"
          ? { state: "signed_out", message: "This account needs to sign in again." }
          : await services.gitHub.check(account);
      access.set(key, { at: Date.now(), result });
    }),
  );
  return json(await view(services));
}

/** `PUT {mode: "cli"}` or `{mode: "specific", host, login}`: chooses the account. The terminal's own stays as it is. */
export async function chooseAccount(
  request: Request,
  services: AccountServices,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { mode, host, login } = await readJson<{ mode: string; host: string; login: string }>(
    request,
  );
  const cli = await services.active.list(true);
  if (mode === "cli") {
    const now = activeInCli(cli);
    if (!now) return json({ error: "The GitHub CLI has no active account" }, 409);
    await services.settings.update({
      account: { mode },
      agreedCliAccount: { host: now.host, login: now.login },
    });
    return json(await view(services));
  }
  const found = cli.accounts.find((account) => account.host === host && account.login === login);
  if (mode !== "specific" || !found) return json({ error: "No such account" }, 400);
  await services.settings.update({
    account: { mode, host: found.host, login: found.login },
  });
  return json(await view(services));
}
