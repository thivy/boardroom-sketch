import {
  AccountError,
  accountKey,
  agentRoles,
  modelChoice,
  type AccountRef,
  type ActiveAccount,
  type AgentRole,
  type ModelChoices,
  type ModelStore,
  type ModelUse,
  type ModelView,
} from "@app/contracts";
import { firstOf, PREFERRED, type AgentAccount } from "./model";
import { modelsOf } from "./runtime";
import { assessIdea } from "../assess-idea/agent";
import { compareTopics } from "../compare-topics/agent";
import { connect } from "../connect/agent";
import { extract } from "../extract/agent";
import { findThemes } from "../find-themes/agent";
import { listen } from "../listen/agent";
import { nudge } from "../nudge/agent";
import { readPostIts } from "../read-post-its/agent";
import { triage } from "../triage/agent";
import { wrapUp } from "../wrap-up/agent";
import { writeBrief } from "../write-brief/agent";
import { ask } from "../ask/agent";
import { buildDemo, PREFERRED_FOR_CODE } from "../build-demo/agent";

export { gitHubAccounts, copilotClient, modelsOf } from "./runtime";
export { forgetCopilotSession as forgetAsk } from "../ask/session";
export { firstOf, PREFERRED, parseJson } from "./model";
export { PREFERRED_FOR_CODE } from "../build-demo/agent";
export { sessionSettings, abortOnSignal } from "./session-settings";

export async function modelCatalog(account: AccountRef, fresh: boolean) {
  const options = await modelsOf(account, fresh);
  const recommended: ModelView["recommended"] = {};
  for (const role of agentRoles) {
    if (role === "ask") continue;
    const available = role === "readPostIts" ? options.filter((item) => item.vision) : options;
    const id =
      firstOf(available, role === "buildDemo" ? PREFERRED_FOR_CODE : PREFERRED) ??
      (role === "readPostIts" ? available[0]?.id : undefined);
    if (id) recommended[role] = id;
  }
  return { options, recommended };
}

export function workspaceAgents(active: ActiveAccount, store: ModelStore) {
  const forAccount = (
    who: AccountRef,
    id: number | null,
    previousAsk?: string | null,
    live = false,
  ) => {
    const key = accountKey(who);
    const read = (): ModelChoices =>
      id === null ? { workspace: null, overrides: {} } : store.get(key, id);
    const profile = read();
    if (previousAsk !== undefined) profile.overrides.ask = previousAsk;
    return agentsFor(who, profile, {
      async verify() {
        if (accountKey(await active.require()) !== key)
          throw new AccountError(
            "changed",
            "The Copilot account changed. Check the account before retrying.",
          );
      },
      current: live ? read : undefined,
      record: (use) => {
        if (id !== null) store.record(key, id, use);
      },
    });
  };
  return {
    agentsFor: forAccount,
    openAgents: async (id?: number, live = false) =>
      forAccount(await active.require(), id ?? null, undefined, live),
    askModel: (who: AccountRef, id: number) => modelChoice(store.get(accountKey(who), id), "ask"),
  };
}

/** A job retains the selected identity, not a shared conversation. */
export function agentsFor(
  selected: AccountRef,
  choices: ModelChoices = { workspace: null, overrides: {} },
  options?: {
    verify: () => Promise<void>;
    record: (use: ModelUse) => void;
    current?: () => ModelChoices;
  },
) {
  const account = { ...selected };
  function bind<Args extends unknown[], Result extends object>(
    role: AgentRole,
    run: (account: AgentAccount, ...args: Args) => Promise<Result>,
  ) {
    return async (...args: Args) => {
      const profile = options?.current?.() ?? choices;
      const model = modelChoice(profile, role) ?? undefined;
      const source = !model
        ? "Recommended"
        : profile.overrides[role] === undefined
          ? "Item default"
          : "Custom";
      await options?.verify();
      const result = await run({ ...account, model }, ...args);
      const used = "model" in result && typeof result.model === "string" ? result.model : model;
      const modelUse: ModelUse = { role, model: used ?? null, source, at: Date.now() };
      try {
        options?.record(modelUse);
      } catch (error) {
        console.error("Could not record agent model activity", error);
      }
      return { ...result, modelUse };
    };
  }
  return {
    assessIdea: bind("assessIdea", assessIdea),
    compareTopics: bind("compareTopics", compareTopics),
    connect: bind("connect", connect),
    extract: bind("extract", extract),
    findThemes: bind("findThemes", findThemes),
    listen: bind("listen", listen),
    nudge: bind("nudge", nudge),
    readPostIts: bind("readPostIts", readPostIts),
    triage: bind("triage", triage),
    wrapUp: bind("wrapUp", wrapUp),
    writeBrief: bind("writeBrief", writeBrief),
    buildDemo: bind("buildDemo", buildDemo),
    ask: bind("ask", ask),
  };
}
