import {
  accountKey,
  type AccountRef,
  type CopilotAccess,
  type GitHubAccounts,
} from "@app/contracts";
import {
  CopilotClient,
  RuntimeConnection,
  type SessionGitHubOptions,
} from "@microsoft/copilot-sdk";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forgetToken, listAccounts, tokenFor } from "./gh";

let client: Promise<CopilotClient> | undefined;

/** One runtime serves every chat and model call; it starts with the first use. */
export function copilotClient(): Promise<CopilotClient> {
  client ??= (async () => {
    const created = new CopilotClient({
      mode: "coding-agent",
      // By default the runtime loads into this process, where a crash in it would end the server and
      // any recording with it. A process of its own keeps the two apart.
      runtime: RuntimeConnection.forSpawnedStdio(),
      // Every session names its own account. Left on, a session without one would quietly use whichever
      // sign-in the runtime found first.
      github: { useLoggedInUser: false },
    });
    await created.start();
    return created;
  })().catch((error) => {
    client = undefined;
    throw error;
  });
  return client;
}

/** What makes a session run as one account, and nobody else. */
export const asAccount = async (account: AccountRef): Promise<SessionGitHubOptions> => ({
  token: await tokenFor(account),
  telemetryEnabled: false,
});

const MODELS_MS = 30 * 60_000;
const models = new Map<string, { ids: Promise<string[]>; at: number }>();

/** The models an account may use. Accounts can have different ones, so each is asked for itself. */
export function modelsOf(account: AccountRef): Promise<string[]> {
  const key = accountKey(account);
  const known = models.get(key);
  if (known && Date.now() - known.at < MODELS_MS) return known.ids;
  const ids = (async () => {
    const runtime = await copilotClient();
    const list = await runtime.rpc.models.list({ gitHubToken: await tokenFor(account) });
    return list.models.map((model) => model.id);
  })();
  models.set(key, { ids, at: Date.now() });
  ids.catch(() => models.delete(key));
  return ids;
}

/** Why Copilot refused an account, from the only thing the runtime gives: its message. */
export function accessFrom(message: string): CopilotAccess {
  if (/\b401\b|bad credentials|unauthorized/i.test(message)) {
    return { state: "signed_out", message: "This account needs to sign in again." };
  }
  if (/\b40[34]\b|not (?:have|licensed|entitled)|no access|subscription|forbidden/i.test(message)) {
    return { state: "no_copilot", message: "Copilot is not available on this account." };
  }
  return { state: "unreachable", message: "Copilot could not be reached. Check the connection." };
}

export const gitHubAccounts: GitHubAccounts = {
  list: listAccounts,

  async check(account) {
    try {
      models.delete(accountKey(account));
      const ids = await modelsOf(account);
      return ids.length > 0
        ? { state: "ready" }
        : { state: "no_copilot", message: "Copilot is not available on this account." };
    } catch (error) {
      const access = accessFrom(error instanceof Error ? error.message : String(error));
      if (access.state === "signed_out") forgetToken(account);
      return access;
    }
  },
};

/** This is a chat or a typed answer, not an agent: no shell, no files, no MCP servers, whatever the user has installed. */
export const NO_TOOLS = ["builtin:*", "mcp:*", "custom:*"];

/** A folder with nothing in it, so the runtime does not pick up instructions from wherever the server runs. */
export function emptyWorkingDirectory() {
  const directory = join(tmpdir(), "boardroom-sketch-chat");
  mkdirSync(directory, { recursive: true });
  return directory;
}
