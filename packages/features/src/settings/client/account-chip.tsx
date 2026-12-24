import { Field, FieldLabel } from "@app/ui/components/field";
import { Input } from "@app/ui/components/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@app/ui/components/dialog";
import { Switch } from "@app/ui/components/switch";
import { cn } from "@app/ui/lib/utils";
import { useIsMutating } from "@tanstack/react-query";
import { Settings2Icon, CircleUserRoundIcon, XIcon } from "lucide-react";
import { AccountPicker, Avatar } from "./account-picker";
import { useAccountActions, useAccounts } from "./use-accounts";
import { usePreferences, useUpdatePreferences } from "./use-preferences";

function Preferences() {
  const preferences = usePreferences();
  const update = useUpdatePreferences();
  if (preferences.isError)
    return (
      <p role="alert" className="text-destructive">
        {preferences.error.message}
      </p>
    );
  if (!preferences.data) return <p role="status">Loading preferences…</p>;
  const { autoPocs, signature } = preferences.data;
  return (
    <div className="grid divide-y overflow-hidden rounded-xl border bg-background">
      <label className="flex items-center justify-between gap-5 p-4">
        <span>
          <span className="block font-medium">Automatic prototypes</span>
          <span className="block text-xs text-muted-foreground">
            Build up to three per meeting. You can still build one manually.
          </span>
        </span>
        <Switch
          size="sm"
          checked={autoPocs}
          onCheckedChange={(checked) => update.mutate({ autoPocs: checked })}
        />
      </label>
      <Field className="items-center gap-3 p-4 sm:grid-cols-2">
        <FieldLabel className="text-sm text-foreground">Signature on confirmed items</FieldLabel>
        <Input
          key={signature ?? ""}
          defaultValue={signature ?? ""}
          placeholder="Your name or initials"
          maxLength={24}
          onBlur={(event) => {
            const next = event.currentTarget.value.trim() || null;
            if (next !== signature) update.mutate({ signature: next });
          }}
        />
      </Field>
      {update.isError && (
        <p role="alert" className="p-4 text-destructive">
          {update.error.message}
        </p>
      )}
    </div>
  );
}

/** Whose Copilot is in use, on every page. Selecting it opens the list. */
export function AccountChip() {
  const accounts = useAccounts();
  const { check } = useAccountActions();
  const checking = useIsMutating({ mutationKey: ["accounts", "check"] }) > 0;
  const view = accounts.data;
  const current = view?.current;
  const light = current
    ? "bg-ok"
    : view?.problem && view.problem.code !== "not_chosen"
      ? "bg-amber"
      : "bg-muted-foreground/50";

  return (
    <Dialog onOpenChange={(open) => open && !checking && check.mutate(false)}>
      <DialogTrigger
        title="Account and preferences"
        aria-label={current ? `GitHub account: ${current.login}` : "Choose a GitHub account"}
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[13px] transition-colors outline-none hover:bg-muted focus-visible:outline-2 aria-expanded:bg-muted"
      >
        <span className="relative">
          {current ? (
            <Avatar login={current.login} host={current.host} />
          ) : (
            <CircleUserRoundIcon className="size-6 text-muted-foreground" strokeWidth={1.5} />
          )}
          <span
            className={cn(
              "absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-background",
              light,
            )}
          />
        </span>
        <span className="hidden max-w-24 truncate font-medium xl:block">
          {current?.login ?? "Account"}
        </span>
        <Settings2Icon className="hidden size-4 text-muted-foreground lg:block" />
      </DialogTrigger>
      <DialogContent className="max-w-xl gap-3 text-sm">
        <div className="mb-2 flex items-center justify-between border-b pb-4">
          <DialogTitle className="text-lg font-semibold tracking-tight">
            Account &amp; preferences
          </DialogTitle>
          <DialogClose
            className="rounded-full bg-muted p-1.5 hover:bg-secondary"
            aria-label="Close settings"
          >
            <XIcon className="size-4" />
          </DialogClose>
        </div>
        <h3 className="section-label">GitHub Copilot</h3>
        {accounts.isPending && <p className="text-xs text-muted-foreground">Checking…</p>}
        {view?.problem?.code === "changed" && (
          <p className="rounded-xl bg-amber/12 px-3 py-2 text-[13px]">
            {view.problem.message} Use it here too? Nothing is sent until you choose.
          </p>
        )}
        {accounts.isError && (
          <p role="alert" className="text-destructive">
            {accounts.error.message}
          </p>
        )}
        {view && (
          <div className="rounded-xl border bg-background p-3">
            <AccountPicker view={view} />
          </div>
        )}
        <h3 className="section-label mt-2">Meeting preferences</h3>
        <Preferences />
      </DialogContent>
    </Dialog>
  );
}
