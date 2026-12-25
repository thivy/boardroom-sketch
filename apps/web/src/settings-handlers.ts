import { copilotModels, gitHubAccounts } from "@app/agents/copilot";
import { createActiveAccount, createSettingsHandlers } from "@app/features/settings/server";
import { settingsStore } from "./storage";

// Which GitHub account everything that uses Copilot runs as.
export const activeAccount = createActiveAccount(gitHubAccounts, settingsStore);

export const settingsHandlers = createSettingsHandlers({
  gitHub: gitHubAccounts,
  active: activeAccount,
  settings: settingsStore,
});

// Opened when a piece of work starts, so it keeps the account it started with.
export const openModel = async () => copilotModels.structured(await activeAccount.require());
export const openCodeModel = async () => copilotModels.code(await activeAccount.require());
