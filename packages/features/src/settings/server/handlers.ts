import {
  checkAccounts,
  chooseAccount,
  getAccounts,
  type AccountServices,
} from "@app/features/settings/server/account-handlers";
import {
  getPreferences,
  updatePreferences,
} from "@app/features/settings/server/preference-handlers";

/** Composes the settings endpoint groups into plain `(Request) => Response` handlers. */
export function createSettingsHandlers(services: AccountServices) {
  return {
    accounts: (request: Request) => getAccounts(request, services),
    checkAccounts: (request: Request) => checkAccounts(request, services),
    chooseAccount: (request: Request) => chooseAccount(request, services),
    preferences: () => getPreferences(services.settings),
    updatePreferences: (request: Request) => updatePreferences(request, services.settings),
  };
}
