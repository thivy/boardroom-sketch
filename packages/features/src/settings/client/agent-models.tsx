import {
  accountKey,
  AGENT_ROLES,
  agentRoles,
  DEFAULT_MODEL,
  effortChoice,
  resolvedEffort,
  modelProblem,
  resolveAgentModels,
  supportsDecisions,
  type AgentRole,
  type ModelProfile,
  type ModelView,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Input } from "@app/ui/components/input";
import { Panel } from "@app/ui/components/panel";
import { useEntrance } from "@app/ui/components/motion";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { cn } from "@app/ui/lib/utils";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { askForAccount } from "@app/features/shared/client/account-need";
import { request, jsonRequest } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";
import { useAccounts } from "@app/features/settings/client/use-accounts";

const groups = [...new Set(agentRoles.map((role) => AGENT_ROLES[role][1]))];
type Edit = {
  draft?: ModelProfile;
  search: string;
  attention: boolean;
  dialog?: "review" | "discard" | "restore";
};

function ModelPanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Panel
      className={cn(
        "grid grid-cols-1 gap-4 p-4 @2xl/models:grid-cols-[minmax(0,1fr)_22rem] @2xl/models:gap-x-8 @2xl/models:px-6 @2xl/models:py-5",
        className,
      )}
    >
      {children}
    </Panel>
  );
}

function ModelActions({ children }: { children: ReactNode }) {
  return (
    <footer className="sticky-surface sticky bottom-0 flex flex-wrap items-center gap-2 py-4">
      {children}
    </footer>
  );
}

function Picker({
  view,
  home,
  saving,
  role,
  profile,
  change,
}: {
  view: ModelView;
  home: boolean;
  saving: boolean;
  role?: AgentRole;
  profile: ModelProfile;
  change: (profile: ModelProfile) => void;
}) {
  const choice = role ? profile.overrides[role] : profile.workspace;
  const value = choice ? `id:${choice}` : "default";
  const { chat, decision } = resolveAgentModels(profile, role, view.options);
  const model = view.options.find((option) => option.id === chat);
  const effort = role ? profile.efforts?.[role] : profile.effort;
  const levels = decision ? [] : (model?.efforts ?? []);
  const name = role ? AGENT_ROLES[role][0] : "Default";
  const defaultLabel =
    !choice && decision ? `Default · ${modelName(view, decision.id)}` : "Default";
  const items = [
    ...(role || !home ? [{ value: "default", label: defaultLabel, disabled: false }] : []),
    ...view.options
      .filter((option) => !option.decision || supportsDecisions(role))
      .map((option) => ({
        value: `id:${option.id}`,
        label: option.name || (option.id === DEFAULT_MODEL ? "Claude Sonnet 5.6" : option.id),
        disabled: role === "readPostIts" && !option.vision,
      })),
  ];
  if (choice && !items.some((item) => item.value === value))
    items.push({ value, label: modelName(view, choice), disabled: true });
  const selected = model && resolvedEffort(profile, role, model);
  function setEffort(level?: string) {
    if (!role) return change({ ...profile, effort: level });
    const overrides = { ...profile.efforts };
    if (level) overrides[role] = level;
    else delete overrides[role];
    change({ ...profile, efforts: overrides });
  }
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="grid min-w-0 grid-cols-1 items-start gap-3">
        <div className="grid min-w-0 gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Model</span>
          <Select
            items={items}
            value={value}
            disabled={saving || !!view.problem}
            onValueChange={(next) => {
              if (!next) return;
              const id = next === "default" ? null : next.slice(3);
              if (!role) return change({ ...profile, workspace: id });
              const overrides = { ...profile.overrides };
              if (!id) delete overrides[role];
              else overrides[role] = id;
              if (
                effort &&
                resolveAgentModels({ ...profile, overrides }, role, view.options).decision
              ) {
                const efforts = { ...profile.efforts };
                delete efforts[role];
                return change({ ...profile, overrides, efforts });
              }
              change({ ...profile, overrides });
            }}
          >
            <SelectTrigger aria-label={`${name} model`} />
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
                  <span className="min-w-0 whitespace-normal wrap-anywhere">{item.label}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {(levels.length > 0 || effort) && (
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              {decision ? "Chat reasoning effort" : "Reasoning effort"}
              {effort && (
                <Button
                  variant="ghost"
                  className="h-4 px-1 text-xs"
                  aria-label={`Reset ${name} reasoning effort`}
                  disabled={saving || !!view.problem}
                  onClick={() => setEffort()}
                >
                  Reset
                </Button>
              )}
            </div>
            {levels.length > 0 && (
              <SegmentedControl
                aria-label={`${name} reasoning effort`}
                className="w-full min-w-0 flex-wrap"
                value={selected ?? ""}
                disabled={saving || !!view.problem}
                onValueChange={(level) => {
                  if (level) setEffort(level);
                }}
              >
                {levels.map((level) => (
                  <SegmentedControlItem key={level} value={level} className="flex-1 px-2 text-xs">
                    {level[0].toUpperCase() + level.slice(1)}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            )}
          </div>
        )}
      </div>
      {decision ? (
        <p className="text-xs text-muted-foreground wrap-anywhere">
          {role === "assessIdea" ? "Screens actions. Final assessment" : "Chat fallback"}:{" "}
          {modelName(view, chat)}
        </p>
      ) : (
        !choice && (
          <p className="text-xs text-muted-foreground wrap-anywhere">
            Default: {modelName(view, chat)}
          </p>
        )
      )}
    </div>
  );
}

function modelName(view: ModelView, id: string) {
  return (
    view.options.find((o) => o.id === id)?.name || (id === DEFAULT_MODEL ? "Claude Sonnet 5.6" : id)
  );
}
function describe(view: ModelView, profile: ModelProfile, role?: AgentRole) {
  const { chat: chosen, decision } = resolveAgentModels(profile, role, view.options);
  const option = view.options.find((o) => o.id === chosen);
  const effort = option && resolvedEffort(profile, role, option);
  const chat = [modelName(view, chosen), effort && `${effort} effort`].filter(Boolean).join(" · ");
  if (!decision) return chat;
  return `${modelName(view, decision.id)} · ${role === "assessIdea" ? "Final assessment" : "Chat fallback"}: ${chat}`;
}

type ItemProps = { occurrenceId?: number };
export function AgentModels({ occurrenceId }: ItemProps) {
  const accounts = useAccounts();
  const current = accounts.data?.current;
  if (accounts.isPending) return <p role="status">Checking your Copilot account…</p>;
  if (!current)
    return (
      <section className="grid justify-items-start gap-3">
        <p role="status">
          {accounts.error?.message ??
            accounts.data?.problem?.message ??
            "Choose a GitHub Copilot account to see available models."}
        </p>
        <Button onClick={() => askForAccount()}>Choose an account</Button>
      </section>
    );
  const key = accountKey(current);
  return <ModelEditor key={`${occurrenceId}:${key}`} account={key} occurrenceId={occurrenceId} />;
}

function ModelEditor({ account, occurrenceId }: { account: string } & ItemProps) {
  const client = useQueryClient();
  const editor = useMemo(
    () => createStore<Edit>({ draft: undefined, search: "", attention: false, dialog: undefined }),
    [],
  );
  const draft = editor.useStore((s) => s.draft);
  const search = editor.useStore((s) => s.search);
  const attention = editor.useStore((s) => s.attention);
  const dialog = editor.useStore((s) => s.dialog);
  const review = useEntrance("detail", dialog);
  const key = ["agent-models", account, occurrenceId];
  const home = occurrenceId === undefined;
  const url = `/api/agent-models?${home ? "scope=home" : `occurrence=${occurrenceId}`}&account=${encodeURIComponent(account)}`;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => request<ModelView>(`${url}&fresh=1`, { signal }),
    retry: false,
    staleTime: 60000,
  });
  const save = useMutation({
    mutationFn: (profile: ModelProfile) => request<ModelView>(url, jsonRequest("PUT", { profile })),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      if (!home) void client.invalidateQueries({ queryKey: ["chat", occurrenceId] });
      editor.reset();
    },
    onError: () => editor.set({ dialog: undefined }),
  });
  const refresh = () => {
    save.reset();
    void client.invalidateQueries({ queryKey: ["accounts"] });
    void query.refetch();
  };
  const view = query.data;
  if (!view)
    return query.isPending ? (
      <p role="status">Checking available models…</p>
    ) : (
      <div role="alert">
        {query.error?.message} <Button onClick={refresh}>Check again</Button>
      </div>
    );
  const profile = draft ?? view.profile;
  const conflict = !!draft && draft.revision !== view.profile.revision;
  const issues = agentRoles.filter((role) => modelProblem(profile, role, view.options));
  const defaultIssue = modelProblem(profile, undefined, view.options);
  const blocked = issues.length > 0 || !!defaultIssue;
  const changed = agentRoles.filter((role) => {
    const before = resolveAgentModels(view.profile, role, view.options);
    const after = resolveAgentModels(profile, role, view.options);
    return (
      profile.overrides[role] !== view.profile.overrides[role] ||
      profile.efforts?.[role] !== view.profile.efforts?.[role] ||
      effortChoice(profile, role) !== effortChoice(view.profile, role) ||
      before.chat !== after.chat ||
      before.decision?.id !== after.decision?.id
    );
  });
  const dirty =
    profile.workspace !== view.profile.workspace ||
    profile.effort !== view.profile.effort ||
    changed.length > 0;
  const cannotSave =
    !dirty || !!view.problem || !!query.error || blocked || conflict || save.isPending;
  const saveButton = (
    <Button disabled={cannotSave} onClick={() => save.mutate(profile)}>
      {save.isPending ? "Saving…" : "Save changes"}
    </Button>
  );
  const custom = agentRoles.filter(
    (role) =>
      !issues.includes(role) &&
      (profile.overrides[role] !== undefined || profile.efforts?.[role] !== undefined),
  ).length;
  const visible = agentRoles.filter(
    (role) =>
      (!attention || issues.includes(role)) &&
      AGENT_ROLES[role].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const change = (draft: ModelProfile) => {
    save.reset();
    editor.set({ draft, dialog: undefined });
  };
  const picker = { home, view, saving: save.isPending, profile, change };
  return (
    <div className="@container/models grid min-w-0 grid-cols-1 gap-6">
      {!dialog ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground wrap-anywhere">
                GitHub Copilot · {account}
              </p>
            </div>
            <Button
              variant="outline"
              disabled={query.isFetching || save.isPending}
              onClick={refresh}
            >
              {query.isFetching ? "Checking…" : "Check again"}
            </Button>
          </div>
          <ModelPanel className="@2xl/models:p-6">
            <div>
              <h3 className="text-base font-semibold tracking-tight">
                {home ? "Workspace defaults" : "Defaults for this item"}
              </h3>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                {home
                  ? "New items copy these choices. Existing items keep their settings."
                  : "Default uses the workspace choices saved when this item was created. An item default overrides inherited agent choices."}{" "}
                Choose reasoning effort separately where supported.
              </p>
            </div>
            <Picker {...picker} />
            <p className="text-xs text-muted-foreground @2xl/models:col-span-2">
              Uses this account’s Copilot allowance. Live analysis can run many times per meeting.
              Choosing a model does not enable analysis or send meeting data.
            </p>
          </ModelPanel>
          {(view.problem || query.error || save.error) && (
            <p role="alert" className="text-destructive">
              {save.error?.message ?? query.error?.message ?? `Not verified. ${view.problem}`}
            </p>
          )}
          {conflict && (
            <div role="alert" className="grid justify-items-start gap-2">
              Choices changed elsewhere. Review your draft against the latest settings before
              replacing them.
              <Button
                variant="outline"
                onClick={() => change({ ...profile, revision: view.profile.revision })}
              >
                Keep my draft and compare
              </Button>
            </div>
          )}
          {save.isSuccess && !dirty && (
            <p role="status">Saved for new work. Existing results are unchanged.</p>
          )}
          {blocked && !view.problem && (
            <div role="alert" className="grid justify-items-start gap-2">
              <p>
                {defaultIssue ??
                  "Choose compatible models and reasoning levels for the affected agents before saving."}
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Input
              aria-label="Find an agent"
              placeholder="Search by job or agent…"
              className="min-w-0 max-w-xs"
              value={search}
              onValueChange={(search) => editor.set({ search })}
            />
            <span className="text-sm">
              {agentRoles.length - custom - issues.length} following · {custom} custom
            </span>
            <Button
              variant="outline"
              disabled={!attention && !issues.length}
              aria-pressed={attention}
              onClick={() => editor.set({ attention: !attention, search: "" })}
            >
              {attention
                ? "Show all"
                : issues.length === 1
                  ? "1 needs attention"
                  : `${issues.length} need attention`}
            </Button>
          </div>
          {!visible.length && <p>No agents match this filter.</p>}
          {[...groups]
            .sort(
              (a, b) =>
                Number(issues.some((r) => AGENT_ROLES[r][1] === b)) -
                Number(issues.some((r) => AGENT_ROLES[r][1] === a)),
            )
            .map((group) => {
              const roles = visible.filter((role) => AGENT_ROLES[role][1] === group);
              if (!roles.length) return null;
              return (
                <section key={group} className="min-w-0">
                  <h3 className="section-label mb-3">{group}</h3>
                  <div className="grid gap-2">
                    {roles.map((role) => {
                      const [name, , description] = AGENT_ROLES[role];
                      const issue = modelProblem(profile, role, view.options);
                      const last = view.recent.find((item) => item.role === role);
                      return (
                        <ModelPanel key={role} className="items-start">
                          <div>
                            <h4 className="text-[15px] font-medium">{name}</h4>
                            <p className="mt-1 max-w-prose text-[13px] leading-relaxed text-muted-foreground">
                              {description}
                            </p>
                            {last && (
                              <p className="mt-3 text-xs text-muted-foreground wrap-anywhere">
                                Last used: {last.model ?? "Model not recorded"}
                                {last.effort && ` · ${last.effort} effort`} · {last.source} ·{" "}
                                {new Date(last.at).toLocaleString()}
                              </p>
                            )}
                          </div>
                          <div className="grid min-w-0 grid-cols-1 gap-1">
                            <Picker {...picker} role={role} />
                            {issue && (
                              <p className="text-xs text-destructive wrap-anywhere">
                                {view.problem ? "Not verified" : issue}
                              </p>
                            )}
                          </div>
                        </ModelPanel>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          <ModelActions>
            <Button
              variant="ghost"
              disabled={save.isPending}
              onClick={() => editor.set({ dialog: "restore" })}
            >
              Restore defaults
            </Button>
            {dirty && (
              <Button
                variant="outline"
                disabled={save.isPending}
                onClick={() => editor.set({ dialog: "discard" })}
              >
                Discard
              </Button>
            )}
            <div className="ms-auto flex flex-wrap gap-2">
              {saveButton}
              <Button
                variant="outline"
                disabled={cannotSave}
                onClick={() => editor.set({ dialog: "review" })}
              >
                Review changes
              </Button>
            </div>
          </ModelActions>
        </>
      ) : (
        <section ref={review} className="grid grid-cols-1 gap-4 pb-4">
          <h2 tabIndex={-1} ref={focusStep} className="text-lg font-semibold">
            {dialog === "review"
              ? "Review changes"
              : dialog === "restore"
                ? "Restore defaults?"
                : "Discard changes?"}
          </h2>
          {dialog === "review" ? (
            <>
              <p className="wrap-anywhere">
                {account} · {changed.length} of {agentRoles.length} assignments changing.
              </p>
              <p className="text-sm">
                Default: {describe(view, view.profile)} → {describe(view, profile)}
              </p>
              <ul className="grid gap-3 text-sm wrap-anywhere">
                {changed.map((role) => (
                  <li key={role}>
                    <strong>{AGENT_ROLES[role][0]}</strong>
                    <br />
                    {describe(view, view.profile, role)} → {describe(view, profile, role)}
                  </li>
                ))}
                {agentRoles
                  .filter(
                    (role) =>
                      !changed.includes(role) &&
                      (profile.overrides[role] !== undefined ||
                        profile.efforts?.[role] !== undefined),
                  )
                  .map((role) => (
                    <li key={role}>
                      {AGENT_ROLES[role][0]} stays on {describe(view, profile, role)}
                    </li>
                  ))}
              </ul>
              <p>
                {home
                  ? "Applies to new workspace items only."
                  : "Applies to the next live analysis and new jobs for this item."}{" "}
                Work already underway keeps its settings. Nothing will be reread. Frequent or
                automatic work may change your Copilot usage.
              </p>
            </>
          ) : (
            <p>
              {dialog === "restore"
                ? home
                  ? "Reset new items to Claude Sonnet 5.6. Save changes to apply."
                  : "Restore this item's original workspace choices. Save changes to apply."
                : "Your saved choices will not change."}
            </p>
          )}
          <ModelActions>
            <Button
              variant="outline"
              disabled={save.isPending}
              onClick={() => editor.set({ dialog: undefined })}
            >
              Keep editing
            </Button>
            {dialog === "review" ? (
              saveButton
            ) : (
              <Button
                onClick={() => {
                  if (dialog === "restore")
                    return change({
                      workspace: home ? DEFAULT_MODEL : null,
                      inherited: view.profile.inherited,
                      overrides: {},
                      revision: view.profile.revision,
                    });
                  editor.reset();
                }}
              >
                {dialog === "restore" ? "Restore" : "Discard changes"}
              </Button>
            )}
          </ModelActions>
        </section>
      )}
    </div>
  );
}

function focusStep(element: HTMLElement | null) {
  element?.focus();
}
