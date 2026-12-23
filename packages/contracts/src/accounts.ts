/** A GitHub account, as the GitHub CLI names it. */
export type AccountRef = { host: string; login: string };

export type GitHubAccount = AccountRef & {
  /** The one the person's terminal uses. */
  active: boolean;
  /** `expired`: the CLI knows the account but its sign-in no longer works. */
  state: "ok" | "expired";
  /** `environment`: a token variable, used only when the CLI has no accounts of its own. */
  source: "cli" | "environment";
};

export type GitHubCli = {
  installed: boolean;
  accounts: GitHubAccount[];
  /** A token variable is set. The app ignores it when the CLI has accounts, and says so. */
  environmentToken: boolean;
};

export type CopilotAccess = {
  state: "ready" | "no_copilot" | "signed_out" | "unreachable";
  message?: string;
};

/** Where accounts come from. The token itself never crosses this port. */
export interface GitHubAccounts {
  list(): Promise<GitHubCli>;
  /** Whether Copilot works with an account. */
  check(account: AccountRef): Promise<CopilotAccess>;
}

/** `cli` follows the account that is active in the GitHub CLI; `specific` keeps the app on one. */
export type AccountChoice = { mode: "cli" } | ({ mode: "specific" } & AccountRef);

export type AccountProblem =
  /** Nobody has said which account to use yet. */
  | "not_chosen"
  /** The CLI's active account is no longer the one that was agreed to. */
  | "changed"
  /** The chosen account is gone from the CLI. */
  | "missing"
  | "expired"
  | "no_cli"
  | "no_accounts";

/** Copilot cannot be used until the person decides something. Never answered by trying another account. */
export class AccountError extends Error {
  readonly code: AccountProblem;

  constructor(code: AccountProblem, message: string) {
    super(message);
    this.name = "AccountError";
    this.code = code;
  }
}

/** The account the app uses. `require` rejects with an `AccountError` when there is none to use. */
export interface ActiveAccount {
  require(): Promise<AccountRef>;
}

export const accountKey = ({ host, login }: AccountRef) => `${host}/${login}`;
