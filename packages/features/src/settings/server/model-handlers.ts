import {
  accountKey,
  agentRoles,
  AGENT_ROLES,
  isAuto,
  modelProblem,
  type AccountRef,
  type ActiveAccount,
  type ModelOption,
  type ModelStore,
  type ModelView,
} from "@app/contracts";
import { z } from "zod";
import { accountProblem } from "@app/features/shared/server/account-problem";
import {
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";

const choice = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .refine((value) => !isAuto(value));
const perAgent = z.partialRecord(z.enum(agentRoles), choice);
const choices = z.object({
  revision: z.int().nonnegative(),
  workspace: choice.nullable(),
  overrides: perAgent,
  effort: choice.optional(),
  efforts: perAgent.optional(),
});

export function createModelHandler(
  active: ActiveAccount,
  store: ModelStore,
  catalog: (account: AccountRef, fresh: boolean) => Promise<Pick<ModelView, "options">>,
) {
  return async (request: Request) => {
    const home = queryParam(request, "scope") === "home";
    const id = home ? null : idParam(request, "occurrence");
    if (id === undefined || (home && queryParam(request, "occurrence") !== null))
      return json({ error: "Choose Home, a meeting or a thought." }, 400);
    if (id !== null && !store.exists(id))
      return json({ error: "This meeting or thought is unavailable." }, 404);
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
      const submitted = saving
        ? choices.safeParse((await readJson<{ profile: unknown }>(request)).profile)
        : undefined;
      if (submitted && (!submitted.success || (home && submitted.data.workspace === null)))
        return json({ error: "Invalid model choices." }, 400);
      let options: ModelOption[] = [];
      let problem: string | undefined;
      try {
        ({ options } = await catalog(who, saving || queryParam(request, "fresh") === "1"));
        if (!options.some((option) => !option.decision))
          problem = "No chat models are available to this account.";
      } catch (error) {
        const denied = accountProblem(error);
        if (denied) return denied;
        problem = "Could not verify Copilot models. Check your connection and account.";
      }
      if (accountKey(await active.require()) !== account) return changed();
      if (id !== null && !store.exists(id))
        return json({ error: "This meeting or thought is unavailable." }, 404);
      if (submitted?.success) {
        if (problem) return json({ error: problem }, 503);
        const profile = { ...submitted.data, inherited: store.get(account, id).inherited };
        const issue = modelProblem(profile, undefined, options);
        if (issue) return json({ error: `Default: ${issue}.` }, 409);
        for (const role of agentRoles) {
          const issue = modelProblem(profile, role, options);
          if (issue) return json({ error: `${AGENT_ROLES[role][0]}: ${issue}.` }, 409);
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
        problem,
        recent: id === null ? [] : store.recent(account, id),
      } satisfies ModelView);
    } catch (error) {
      const problem = accountProblem(error);
      if (problem) return problem;
      throw error;
    }
  };
}
