import {
  accountKey,
  AGENT_ROLES,
  agentRoles,
  modelChoice,
  modelProblem,
  type AgentRole,
  type ModelProfile,
  type ModelView,
  type Occurrence,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import { Settings2Icon, XIcon } from "@app/ui/components/icons";
import { Input } from "@app/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useMemo } from "react";
import { askForAccount } from "../../shared/client/account-need";
import { request, jsonRequest } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { useAccounts } from "./use-accounts";

const groups = [...new Set(agentRoles.map((role) => AGENT_ROLES[role][1]))];
type Edit = {
  draft?: ModelProfile;
  search: string;
  attention: boolean;
  dialog?: "review" | "discard" | "restore";
};

function Picker({
  view,
  role,
  profile,
  change,
}: {
  view: ModelView;
  role?: AgentRole;
  profile: ModelProfile;
  change: (profile: ModelProfile) => void;
}) {
  const choice = role ? profile.overrides[role] : profile.workspace;
  const value = choice === undefined ? "follow" : choice === null ? "recommended" : `id:${choice}`;
  const items = [
    ...(role ? [{ value: "follow", label: "Follow default", disabled: false }] : []),
    { value: "recommended", label: "Recommended", disabled: false },
    ...view.options.map((option) => ({
      value: `id:${option.id}`,
      label: option.name || option.id,
      disabled: role === "readPostIts" && !option.vision,
      option,
    })),
  ];
  if (choice && !items.some((item) => item.value === value))
    items.push({ value, label: choice, disabled: true });
  return (
    <Select
      items={items}
      value={value}
      disabled={!!view.problem}
      onValueChange={(next) => {
        if (!next) return;
        const id = next === "recommended" ? null : next.slice(3);
        if (!role) return change({ ...profile, workspace: id });
        const overrides = { ...profile.overrides };
        if (next === "follow") delete overrides[role];
        else overrides[role] = id;
        change({ ...profile, overrides });
      }}
    >
      <SelectTrigger aria-label={role ? `${AGENT_ROLES[role][0]} model` : "Default model"} />
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
            <span className="grid min-w-0 whitespace-normal wrap-anywhere">
              {item.label}
              {"option" in item && (
                <span className="text-xs text-muted-foreground">
                  {item.option.name && item.option.name !== item.option.id
                    ? `${item.option.id} · `
                    : ""}
                  {item.option.vision ? "Reads photos" : "Text only"} ·{" "}
                  {item.option.multiplier == null
                    ? "Usage unknown"
                    : `${item.option.multiplier}× usage`}
                </span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function describe(view: ModelView, profile: ModelProfile, role: AgentRole) {
  const chosen = modelChoice(profile, role);
  const source = profile.overrides[role] === undefined ? "Default" : "Custom";
  return `${source} · ${chosen ?? `Recommended (${view.recommended[role] ?? "Copilot chooses"})`}`;
}

export function AgentModelsDialog({ occurrence }: { occurrence: Occurrence }) {
  const panel = useMemo(() => createStore({ open: false, dirty: false }), []);
  const open = panel.useStore((s) => s.open);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && panel.get().dirty && !window.confirm("Discard unsaved agent model changes?"))
          return;
        panel.set({ open: next, dirty: false });
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" title="Agent models" aria-label="Agent models">
            <Settings2Icon />
            <span className="max-lg:sr-only">Agent models</span>
          </Button>
        }
      />
      <DialogContent className="max-w-3xl grid-cols-1 gap-4 max-sm:p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <DialogTitle>Agent models</DialogTitle>
            <p className="truncate text-sm text-muted-foreground" title={occurrence.title}>
              {occurrence.kind === "thought" ? "Think aloud" : "Meeting"} · {occurrence.title}
            </p>
          </div>
          <DialogClose className="size-8 shrink-0 p-0" aria-label="Close agent models">
            <XIcon className="size-4" />
          </DialogClose>
        </div>
        {open && (
          <AgentModels occurrenceId={occurrence.id} onDirty={(dirty) => panel.set({ dirty })} />
        )}
      </DialogContent>
    </Dialog>
  );
}

type ItemProps = { occurrenceId: number; onDirty?: (dirty: boolean) => void };
export function AgentModels({ occurrenceId, onDirty }: ItemProps) {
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
  return (
    <ModelEditor
      key={`${occurrenceId}:${key}`}
      account={key}
      occurrenceId={occurrenceId}
      onDirty={onDirty}
    />
  );
}

function ModelEditor({ account, occurrenceId, onDirty }: { account: string } & ItemProps) {
  const client = useQueryClient();
  const editor = useMemo(
    () => createStore<Edit>({ draft: undefined, search: "", attention: false, dialog: undefined }),
    [],
  );
  const draft = editor.useStore((s) => s.draft);
  const search = editor.useStore((s) => s.search);
  const attention = editor.useStore((s) => s.attention);
  const dialog = editor.useStore((s) => s.dialog);
  const key = ["agent-models", account, occurrenceId];
  const url = `/api/agent-models?occurrence=${occurrenceId}&account=${encodeURIComponent(account)}`;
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
      void client.invalidateQueries({ queryKey: ["chat", occurrenceId] });
      onDirty?.(false);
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
  const blocked =
    issues.some((role) => modelChoice(profile, role) !== null) ||
    (profile.workspace !== null && !view.options.some((item) => item.id === profile.workspace));
  const changed = agentRoles.filter(
    (role) =>
      profile.overrides[role] !== view.profile.overrides[role] ||
      modelChoice(profile, role) !== modelChoice(view.profile, role),
  );
  const dirty = profile.workspace !== view.profile.workspace || changed.length > 0;
  const custom = agentRoles.filter(
    (role) => !issues.includes(role) && profile.overrides[role] !== undefined,
  ).length;
  const visible = agentRoles.filter(
    (role) =>
      (!attention || issues.includes(role)) &&
      AGENT_ROLES[role].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const change = (draft: ModelProfile) => {
    save.reset();
    onDirty?.(
      draft.workspace !== view.profile.workspace ||
        agentRoles.some((role) => draft.overrides[role] !== view.profile.overrides[role]),
    );
    editor.set({ draft, dialog: undefined });
  };
  return (
    <section className="grid min-w-0 grid-cols-1 gap-5" aria-label="Agent models">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground wrap-anywhere">GitHub Copilot · {account}</p>
        </div>
        <Button variant="outline" disabled={query.isFetching || save.isPending} onClick={refresh}>
          {query.isFetching ? "Checking…" : "Check again"}
        </Button>
      </div>
      <div className="grid gap-3 rounded-panel border p-4 lg:grid-cols-[1fr_18rem]">
        <div>
          <h3 className="font-semibold">Default model for this item</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Recommended chooses a model for each job. Changes here affect only this item, not other
            meetings or thoughts.
          </p>
        </div>
        <Picker view={view} profile={profile} change={change} />
        <p className="text-xs text-muted-foreground lg:col-span-2">
          Uses this account’s Copilot allowance. Live analysis can run many times per meeting. Rates
          are relative, not a total cost. Choosing a model does not enable analysis or send meeting
          data.
        </p>
      </div>
      {(view.problem || query.error || save.error) && (
        <p role="alert" className="text-destructive">
          {save.error?.message ?? query.error?.message ?? `Not verified. ${view.problem}`}
        </p>
      )}
      {conflict && (
        <div role="alert" className="grid justify-items-start gap-2">
          Choices changed elsewhere. Review your draft against the latest settings before replacing
          them.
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
          <p>Choose an available model or set the affected agents to Recommended before saving.</p>
          {issues.includes("readPostIts") && profile.overrides.readPostIts === undefined && (
            <Button
              variant="outline"
              onClick={() =>
                change({ ...profile, overrides: { ...profile.overrides, readPostIts: null } })
              }
            >
              Keep Read Post-its on Recommended
            </Button>
          )}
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
              <h3 className="section-label mb-2">{group}</h3>
              <div className="divide-y rounded-panel border">
                {roles.map((role) => {
                  const [name, , description] = AGENT_ROLES[role];
                  const issue = modelProblem(profile, role, view.options);
                  const last = view.recent.find((item) => item.role === role);
                  return (
                    <div
                      key={role}
                      className="grid min-w-0 grid-cols-1 items-center gap-3 p-4 md:grid-cols-[minmax(0,1fr)_minmax(12rem,40%)]"
                    >
                      <div>
                        <h4 className="font-medium">{name}</h4>
                        <p className="text-sm text-muted-foreground">{description}</p>
                        {last && (
                          <p className="mt-1 text-xs text-muted-foreground wrap-anywhere">
                            Last used: {last.model ?? "Model not recorded"} · {last.source} ·{" "}
                            {new Date(last.at).toLocaleString()}
                          </p>
                        )}
                      </div>
                      <div className="grid min-w-0 grid-cols-1 gap-1">
                        <Picker view={view} role={role} profile={profile} change={change} />
                        <p className="text-xs text-muted-foreground wrap-anywhere">
                          {describe(view, profile, role)}
                        </p>
                        {issue && (
                          <p className="text-xs text-destructive wrap-anywhere">
                            {view.problem ? "Not verified" : issue}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background py-3">
        <Button variant="ghost" onClick={() => editor.set({ dialog: "restore" })}>
          Restore recommendations
        </Button>
        {dirty && (
          <Button variant="outline" onClick={() => editor.set({ dialog: "discard" })}>
            Discard
          </Button>
        )}
        <Button
          className="ms-auto"
          disabled={
            !dirty || !!view.problem || !!query.error || blocked || conflict || save.isPending
          }
          onClick={() => editor.set({ dialog: "review" })}
        >
          Review changes
        </Button>
      </div>
      <Dialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open && !save.isPending) editor.set({ dialog: undefined });
        }}
      >
        <DialogContent className="grid-cols-1">
          <DialogTitle>
            {dialog === "review"
              ? "Review changes"
              : dialog === "restore"
                ? "Restore recommendations?"
                : "Discard changes?"}
          </DialogTitle>
          {dialog === "review" ? (
            <>
              <p className="wrap-anywhere">
                {account} · {changed.length} of {agentRoles.length} assignments changing.
              </p>
              <p className="text-sm">
                Default: {view.profile.workspace ?? "Recommended"} →{" "}
                {profile.workspace ?? "Recommended"}
              </p>
              <ul className="grid max-h-[35dvh] gap-3 overflow-y-auto text-sm wrap-anywhere">
                {changed.map((role) => (
                  <li key={role}>
                    <strong>{AGENT_ROLES[role][0]}</strong>
                    <br />
                    {describe(view, view.profile, role)} → {describe(view, profile, role)}
                  </li>
                ))}
                {agentRoles
                  .filter(
                    (role) => !changed.includes(role) && profile.overrides[role] !== undefined,
                  )
                  .map((role) => (
                    <li key={role}>
                      {AGENT_ROLES[role][0]} stays on {describe(view, profile, role)}
                    </li>
                  ))}
              </ul>
              <p>
                Applies to the next live analysis and new jobs for this item. Work already underway
                keeps its model. Nothing will be reread. Frequent or automatic work may change your
                Copilot usage.
              </p>
            </>
          ) : (
            <p>
              {dialog === "restore"
                ? "Clear custom choices for this item and account only. Review and save to apply."
                : "Your saved choices will not change."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={save.isPending}
              onClick={() => editor.set({ dialog: undefined })}
            >
              Keep editing
            </Button>
            {dialog === "review" ? (
              <Button
                disabled={save.isPending || conflict || blocked || !!view.problem || !!query.error}
                onClick={() => save.mutate(profile)}
              >
                {save.isPending ? "Saving…" : "Save changes"}
              </Button>
            ) : (
              <Button
                onClick={() => {
                  if (dialog === "restore")
                    return change({
                      workspace: null,
                      overrides: {},
                      revision: view.profile.revision,
                    });
                  onDirty?.(false);
                  editor.reset();
                }}
              >
                {dialog === "restore" ? "Restore" : "Discard changes"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
