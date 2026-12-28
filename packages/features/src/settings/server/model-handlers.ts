import {
  accountKey,
  agentRoles,
  AGENT_ROLES,
  modelChoice,
  modelProblem,
  type AccountRef,
  type ActiveAccount,
  type ModelOption,
  type ModelProfile,
  type ModelStore,
  type ModelView,
} from "@app/contracts";
import { accountProblem } from "@app/features/shared/server/account-problem";
import {
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";

const validId = (value: unknown) =>
  value === null || (typeof value === "string" && !!value.trim() && value.length <= 256);

function valid(profile: unknown): profile is ModelProfile {
  if (
    !profile ||
    typeof profile !== "object" ||
    !("workspace" in profile) ||
    !validId(profile.workspace) ||
    !("revision" in profile) ||
    typeof profile.revision !== "number" ||
    !Number.isSafeInteger(profile.revision) ||
    profile.revision < 0 ||
    !("overrides" in profile) ||
    !profile.overrides ||
    typeof profile.overrides !== "object" ||
    Array.isArray(profile.overrides)
  )
    return false;
  return Object.entries(profile.overrides).every(
    ([role, id]) => Object.hasOwn(AGENT_ROLES, role) && validId(id),
  );
}

export function createModelHandler(
  active: ActiveAccount,
  store: ModelStore,
  catalog: (
    account: AccountRef,
    fresh: boolean,
  ) => Promise<Pick<ModelView, "options" | "recommended">>,
) {
  return async (request: Request) => {
    const id = idParam(request, "occurrence");
    if (!id) return json({ error: "Choose a meeting or thought." }, 400);
    if (!store.exists(id)) return json({ error: "This meeting or thought is unavailable." }, 404);
    const saving = request.method === "PUT";
    if (saving) {
      const rejected = rejectNonJson(request);
      if (rejected) return rejected;
    }
    try {
      const who = await active.require();
      const account = accountKey(who);
      const changed = () =>
        json({ error: "The account changed. Reopen Agent models to check your choices." }, 409);
      if (queryParam(request, "account") !== account) return changed();
      const body = saving ? await readJson<{ profile: unknown }>(request) : undefined;
      if (saving && !valid(body?.profile)) return json({ error: "Invalid model choices." }, 400);
      let options: ModelOption[] = [];
      let recommended: ModelView["recommended"] = {};
      let problem: string | undefined;
      try {
        ({ options, recommended } = await catalog(
          who,
          saving || queryParam(request, "fresh") === "1",
        ));
        if (!options.length) problem = "No models are available to this account.";
      } catch (error) {
        const denied = accountProblem(error);
        if (denied) return denied;
        problem = "Could not verify Copilot models. Check your connection and account.";
      }
      if (accountKey(await active.require()) !== account) return changed();
      if (!store.exists(id)) return json({ error: "This meeting or thought is unavailable." }, 404);
      if (saving && valid(body?.profile)) {
        if (problem) return json({ error: problem }, 503);
        const profile = body.profile;
        if (profile.workspace !== null && !options.some((item) => item.id === profile.workspace))
          return json({ error: "The default model is unavailable. Check again." }, 409);
        for (const role of agentRoles) {
          const issue = modelProblem(profile, role, options);
          if (issue && modelChoice(profile, role) !== null)
            return json({ error: `${AGENT_ROLES[role][0]}: ${issue}.` }, 409);
        }
        if (!store.save(account, id, profile))
          return json(
            {
              error:
                "Choices changed in another window. Check again and compare your draft before saving.",
            },
            409,
          );
      }
      return json({
        account,
        profile: store.get(account, id),
        options,
        recommended,
        problem,
        recent: store.recent(account, id),
      } satisfies ModelView);
    } catch (error) {
      const problem = accountProblem(error);
      if (problem) return problem;
      throw error;
    }
  };
}
