import {
  AccountError,
  accountKey,
  ModelUnavailableError,
  modelProblem,
  effortChoice,
  resolvedEffort,
  isAuto,
  modelChoice,
  resolveAgentModels,
  type AccountRef,
  type ActiveAccount,
  type AgentModelChoices,
  type AgentRole,
  type ModelStore,
  type ModelUse,
} from "@app/contracts";
import type { AgentAccount } from "@app/agents/copilot/model";
import { catalogueOf } from "@app/agents/copilot/runtime";
import { assessIdea, screenActions } from "@app/agents/assess-idea/agent";
import { compareTopics } from "@app/agents/compare-topics/agent";
import { connect } from "@app/agents/connect/agent";
import { extract } from "@app/agents/extract/agent";
import { findThemes } from "@app/agents/find-themes/agent";
import { listen } from "@app/agents/listen/agent";
import { nudge } from "@app/agents/nudge/agent";
import { readPostIts } from "@app/agents/read-post-its/agent";
import { triage } from "@app/agents/triage/agent";
import { wrapUp } from "@app/agents/wrap-up/agent";
import { writeBrief } from "@app/agents/write-brief/agent";
import { ask } from "@app/agents/ask/agent";
import { buildDemo } from "@app/agents/build-demo/agent";

export { gitHubAccounts, copilotClient, modelsOf } from "@app/agents/copilot/runtime";
export { forgetCopilotSession as forgetAsk } from "@app/agents/ask/session";
export { parseJson } from "@app/agents/copilot/model";
export { sessionSettings, abortOnSignal } from "@app/agents/copilot/session-settings";

function modelOptions({ options, decisions }: Awaited<ReturnType<typeof catalogueOf>>) {
  return [
    ...decisions.map(({ id, name, isDefault }) => ({
      id,
      name,
      vision: false,
      decision: { isDefault },
    })),
    ...options,
  ].filter((o) => !isAuto(o.id) && !isAuto(o.name ?? ""));
}

export async function modelCatalog(account: AccountRef, fresh: boolean) {
  const options = modelOptions(await catalogueOf(account, fresh));
  return { options };
}

export function workspaceAgents(active: ActiveAccount, store: ModelStore) {
  const forAccount = (
    who: AccountRef,
    id: number | null,
    previousAsk?: string | null,
    live = false,
  ) => {
    const key = accountKey(who);
    const read = () => store.get(key, id);
    const profile = read();
    if (previousAsk) profile.overrides.ask = previousAsk;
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
    askEffort: (who: AccountRef, id: number) => effortChoice(store.get(accountKey(who), id), "ask"),
  };
}

/** A job retains the selected identity, not a shared conversation. */
export function agentsFor(
  selected: AccountRef,
  choices: AgentModelChoices = { workspace: null, overrides: {} },
  options?: {
    verify: () => Promise<void>;
    record: (use: ModelUse) => void;
    current?: () => AgentModelChoices;
  },
) {
  const account = { ...selected };
  function bind<Args extends unknown[], Result extends object>(
    role: AgentRole,
    run: (account: AgentAccount, ...args: Args) => Promise<Result>,
  ) {
    return async (...args: Args) => {
      const profile = options?.current?.() ?? choices;
      await options?.verify();
      const catalogue = await catalogueOf(account);
      const available = modelOptions(catalogue);
      const { chat: model, decision: selectedDecision } = resolveAgentModels(
        profile,
        role,
        available,
      );
      const decision = catalogue.decisions.find((o) => o.id === selectedDecision?.id);
      const source =
        !decision && profile.overrides[role]
          ? "Custom"
          : profile.workspace
            ? "Item default"
            : "Workspace";
      const issue = modelProblem(profile, role, available);
      const option = catalogue.options.find((o) => o.id === model);
      if (issue || !option)
        throw new ModelUnavailableError(
          `${issue ?? "Model unavailable"}. Open Agent models to check this job.`,
        );
      const effort = resolvedEffort(profile, role, option);
      const result = await run({ ...account, model, effort, decision }, ...args);
      const used = "model" in result && typeof result.model === "string" ? result.model : model;
      const modelUse: ModelUse = {
        role,
        model: used,
        effort: used === model ? effort : undefined,
        source: used === decision?.id ? "Decision model" : source,
        at: Date.now(),
      };
      try {
        if (!("model" in result) || result.model) options?.record(modelUse);
      } catch (error) {
        console.error("Could not record agent model activity", error);
      }
      return { ...result, modelUse };
    };
  }
  return {
    screenActions: bind("assessIdea", screenActions),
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
