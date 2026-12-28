import { expect, test } from "bun:test";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type GitHubAccount,
  type SettingsStore,
} from "@app/contracts";
import { createActiveAccount } from "@app/features/settings/server/active-account";

const account = (login: string, changes: Partial<GitHubAccount> = {}): GitHubAccount => ({
  host: "github.com",
  login,
  active: false,
  state: "ok",
  source: "cli",
  ...changes,
});

function setUp(accounts: GitHubAccount[], chosen: Partial<AppSettings>, installed = true) {
  const settings = {
    get: async () => ({ ...DEFAULT_SETTINGS, ...chosen }),
  } as SettingsStore;
  const gitHub = {
    list: async () => ({ installed, accounts, environmentToken: false }),
    check: async () => ({ state: "ready" as const }),
  };
  return createActiveAccount(gitHub, settings);
}

const work = { host: "github.com", login: "dana-work" };
const home = { host: "github.com", login: "dana" };

test("follows the CLI only as far as the account that was agreed to", async () => {
  const accounts = [account("dana"), account("dana-work", { active: true })];
  const cli = { account: { mode: "cli" as const } };
  expect(await setUp(accounts, { ...cli, agreedCliAccount: work }).require()).toEqual(work);
  await expect(setUp(accounts, { ...cli, agreedCliAccount: home }).require()).rejects.toMatchObject(
    {
      code: "changed",
    },
  );
});

test("never falls back to another account", async () => {
  const chosen = { account: { mode: "specific" as const, ...work } };
  const others = [account("dana", { active: true })];
  await expect(setUp(others, chosen).require()).rejects.toMatchObject({ code: "missing" });
  const expired = [...others, account("dana-work", { state: "expired" })];
  await expect(setUp(expired, chosen).require()).rejects.toMatchObject({ code: "expired" });
});

test("says what is missing before anything was chosen", async () => {
  await expect(setUp([], {}, false).require()).rejects.toMatchObject({ code: "no_cli" });
  await expect(setUp([], {}).require()).rejects.toMatchObject({ code: "no_accounts" });
  await expect(setUp([account("dana", { active: true })], {}).require()).rejects.toMatchObject({
    code: "not_chosen",
  });
});
