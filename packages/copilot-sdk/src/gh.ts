import {
  AccountError,
  accountKey,
  type AccountRef,
  type GitHubAccount,
  type GitHubCli,
} from "@app/contracts";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Desktop apps may not get the terminal's PATH, so the usual places are tried after it. */
const PLACES =
  process.platform === "win32"
    ? [
        join(process.env.ProgramFiles ?? "C:\\Program Files", "GitHub CLI", "gh.exe"),
        join(process.env.LOCALAPPDATA ?? "", "Programs", "GitHub CLI", "gh.exe"),
        join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WinGet", "Links", "gh.exe"),
        join(homedir(), "scoop", "shims", "gh.exe"),
      ]
    : [
        "/opt/homebrew/bin/gh",
        "/usr/local/bin/gh",
        "/usr/bin/gh",
        "/home/linuxbrew/.linuxbrew/bin/gh",
        join(homedir(), ".local", "bin", "gh"),
      ];

const TOKEN_VARIABLES = [
  "COPILOT_GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GH_ENTERPRISE_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
];
/** How long a token is kept, so a long meeting does not start `gh` hundreds of times. */
const TOKEN_MS = 5 * 60_000;
const ENVIRONMENT_LOGIN = "environment token";

const environmentToken = () =>
  process.env.COPILOT_GITHUB_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_TOKEN;

class NotInstalled extends Error {}

/**
 * Runs the GitHub CLI. It is never given a time limit: stopping it while it refreshes a token can lose
 * the person's sign-in. Token variables are hidden from it, because they would stand in for every account.
 */
async function gh(args: string[]): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...process.env, GH_PROMPT_DISABLED: "1" };
  for (const name of TOKEN_VARIABLES) delete env[name];

  for (const command of ["gh", ...PLACES.filter((place) => existsSync(place))]) {
    const result = await new Promise<string | Error>((resolve) => {
      execFile(command, args, { env, windowsHide: true }, (error, stdout, stderr) => {
        if (!error) resolve(stdout);
        else resolve(error.code === "ENOENT" ? new NotInstalled() : new Error(stderr.trim()));
      });
    });
    if (typeof result === "string") return result;
    if (!(result instanceof NotInstalled)) throw result;
  }
  throw new NotInstalled("The GitHub CLI is not installed");
}

type HostEntry = {
  state?: string;
  error?: string;
  active?: boolean;
  host?: string;
  login?: string;
};

/** Only a refused token is an expired sign-in. Being offline or slow says nothing about the account. */
const wasRefused = ({ state, error = "" }: HostEntry) =>
  state === "error" && /\b401\b|bad credentials|token .*(?:invalid|expired)/i.test(error);

/** The accounts in `gh auth status --json hosts`. An account whose sign-in was refused is kept, as expired. */
export function parseHosts(output: string): GitHubAccount[] {
  const { hosts } = JSON.parse(output) as { hosts?: Record<string, HostEntry[]> };
  return Object.entries(hosts ?? {}).flatMap(([host, entries]) =>
    entries
      .filter((entry) => entry.login)
      .map((entry): GitHubAccount => ({
        host: entry.host ?? host,
        login: entry.login!,
        active: entry.active === true,
        state: wasRefused(entry) ? "expired" : "ok",
        source: "cli",
      })),
  );
}

export async function listAccounts(): Promise<GitHubCli> {
  const hasToken = environmentToken() !== undefined;
  let installed = true;
  let accounts: GitHubAccount[] = [];
  try {
    accounts = parseHosts(await gh(["auth", "status", "--json", "hosts", "--no-refresh"]));
  } catch (error) {
    installed = !(error instanceof NotInstalled);
  }
  if (accounts.length === 0 && hasToken) {
    accounts.push({
      host: "github.com",
      login: ENVIRONMENT_LOGIN,
      active: true,
      state: "ok",
      source: "environment",
    });
  }
  return { installed, accounts, environmentToken: hasToken };
}

const tokens = new Map<string, { token: string; at: number }>();

/** The account's token, kept in memory only. It is never logged, stored or sent to the page. */
export async function tokenFor(account: AccountRef): Promise<string> {
  const key = accountKey(account);
  const known = tokens.get(key);
  if (known && Date.now() - known.at < TOKEN_MS) return known.token;

  let token: string | undefined;
  if (account.login === ENVIRONMENT_LOGIN) {
    token = environmentToken();
  } else {
    const args = ["auth", "token", "--hostname", account.host, "--user", account.login];
    token = await gh(args).then(
      (output) => output.trim(),
      () => undefined,
    );
  }
  if (!token) {
    throw new AccountError("expired", `${account.login} needs to sign in to the GitHub CLI again.`);
  }
  tokens.set(key, { token, at: Date.now() });
  return token;
}

/** Asks for the token afresh next time, for example after Copilot refused it. */
export const forgetToken = (account: AccountRef) => void tokens.delete(accountKey(account));
