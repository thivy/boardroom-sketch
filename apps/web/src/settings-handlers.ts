import { workspaceAgents, gitHubAccounts, modelCatalog } from "@app/agents/copilot";
import {
  createActiveAccount,
  createSettingsHandlers,
  createModelHandler,
} from "@app/features/settings/server";
import { modelStore, settingsStore } from "@app/web/storage";

// Which GitHub account everything that uses Copilot runs as.
export const activeAccount = createActiveAccount(gitHubAccounts, settingsStore);

export const settingsHandlers = createSettingsHandlers({
  gitHub: gitHubAccounts,
  active: activeAccount,
  settings: settingsStore,
});

export const modelHandler = createModelHandler(activeAccount, modelStore, modelCatalog);
export const { agentsFor, openAgents, askModel, askEffort } = workspaceAgents(
  activeAccount,
  modelStore,
);
