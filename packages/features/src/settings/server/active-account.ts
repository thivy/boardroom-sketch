import {
  AccountError,
  accountKey,
  type AccountRef,
  type ActiveAccount,
  type GitHubAccount,
  type GitHubAccounts,
  type GitHubCli,
  type SettingsStore,
} from "@app/contracts";

/** `gh` checks its accounts over the network, so what it said is reused for a moment. */
const LIST_MS = 20_000;

const same = (a: AccountRef, b: AccountRef) => accountKey(a) === accountKey(b);

/** The account the person's terminal is using. github.com wins when several hosts have one. */
export const activeInCli = ({ accounts }: GitHubCli): GitHubAccount | undefined =>
  accounts.find((account) => account.active && account.host === "github.com") ??
  accounts.find((account) => account.active);

/**
 * Which account Copilot runs as. It only ever answers with one the person agreed to: when that one
 * cannot be used it says why, and never tries another, because that could send a work meeting through
 * a personal account.
 */
export function createActiveAccount(gitHub: GitHubAccounts, settings: SettingsStore) {
  let listed: { at: number; cli: Promise<GitHubCli> } | undefined;

  function list(fresh = false): Promise<GitHubCli> {
    if (fresh || !listed || Date.now() - listed.at > LIST_MS) {
      const cli = gitHub.list();
      listed = { at: Date.now(), cli };
      cli.catch(() => (listed = undefined));
    }
    return listed.cli;
  }

  async function find(): Promise<GitHubAccount> {
    const { account: choice, agreedCliAccount } = await settings.get();
    const cli = await list();
    if (cli.accounts.length === 0) {
      throw cli.installed
        ? new AccountError("no_accounts", "The GitHub CLI is not signed in to any account.")
        : new AccountError("no_cli", "The GitHub CLI is not installed.");
    }
    if (!choice) {
      throw new AccountError("not_chosen", "Choose which GitHub account to use first.");
    }

    if (choice.mode === "specific") {
      const found = cli.accounts.find((account) => same(account, choice));
      if (!found) {
        throw new AccountError("missing", `${choice.login} is no longer in the GitHub CLI.`);
      }
      return usable(found);
    }

    const active = activeInCli(cli);
    if (!active) throw new AccountError("missing", "The GitHub CLI has no active account.");
    if (!agreedCliAccount || !same(active, agreedCliAccount)) {
      throw new AccountError("changed", `The GitHub CLI now uses ${active.login}.`);
    }
    return usable(active);
  }

  function usable(account: GitHubAccount): GitHubAccount {
    if (account.state === "expired") {
      throw new AccountError("expired", `${account.login} needs to sign in again.`);
    }
    return account;
  }

  return {
    list,

    async require(): Promise<AccountRef> {
      const { host, login } = await find();
      return { host, login };
    },
  } satisfies ActiveAccount & { list: typeof list };
}

export type ActiveAccountService = ReturnType<typeof createActiveAccount>;
