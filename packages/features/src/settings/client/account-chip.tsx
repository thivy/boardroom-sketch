import { Field, FieldLabel } from "@app/ui/components/field";
import { Input } from "@app/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  PopoverClose,
} from "@app/ui/components/popover";
import { Switch } from "@app/ui/components/switch";
import { cn } from "@app/ui/lib/utils";
import { useIsMutating } from "@tanstack/react-query";
import { Settings2Icon, CircleUserRoundIcon, XIcon } from "@app/ui/components/icons";
import { AccountPicker, Avatar } from "@app/features/settings/client/account-picker";
import { ThemeMenu } from "@app/features/settings/client/theme-menu";
import { useAccountActions, useAccounts } from "@app/features/settings/client/use-accounts";
import {
  usePreferences,
  useUpdatePreferences,
} from "@app/features/settings/client/use-preferences";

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
    <div className="grid gap-1 overflow-hidden rounded-xl bg-well">
      <label className="flex items-center justify-between gap-5 p-4">
        <span>
          <span className="block font-medium">Automatic prototypes</span>
          <span className="block text-xs text-muted-foreground">
            Build up to three per meeting from the conversation and extracted Post-its.
          </span>
        </span>
        <Switch
          size="sm"
          checked={autoPocs}
          onCheckedChange={(checked) => update.mutate({ autoPocs: checked })}
        />
      </label>
      <Field className="gap-2 px-4 pb-4">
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
    <Popover onOpenChange={(open) => open && !checking && check.mutate(false)}>
      <PopoverTrigger
        className="h-10 w-full justify-start gap-3 rounded-control border-0 bg-transparent px-3 hover:bg-sidebar-accent data-open:bg-sidebar-accent"
        title="Account and preferences"
        aria-label={
          current ? `Account and preferences: ${current.login}` : "Account and preferences"
        }
      >
        <span className="relative flex size-5 shrink-0">
          {current ? (
            <Avatar login={current.login} host={current.host} className="size-full" />
          ) : (
            <CircleUserRoundIcon className="size-full text-muted-foreground" strokeWidth={1.5} />
          )}
          <span
            className={cn(
              "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-1 ring-background",
              light,
            )}
          />
        </span>
        <span className="min-w-0 flex-1 truncate text-start font-medium">
          {current?.login ?? "Settings"}
        </span>
        <Settings2Icon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="grid w-md grid-cols-1 gap-3 text-sm [scrollbar-gutter:stable] max-sm:p-3"
      >
        <div className="mb-1 flex items-center justify-between gap-3">
          <PopoverTitle className="text-lg font-semibold tracking-tight">
            Account &amp; preferences
          </PopoverTitle>
          <PopoverClose
            className="size-8 shrink-0 rounded-full border-0 bg-muted p-0 hover:bg-control-hover"
            aria-label="Close settings"
          >
            <XIcon className="size-4" />
          </PopoverClose>
        </div>
        <h3 className="section-label">Appearance</h3>
        <ThemeMenu />
        <h3 className="section-label mt-2">GitHub Copilot</h3>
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
          <div className="rounded-xl bg-well p-3">
            <AccountPicker view={view} />
          </div>
        )}
        <h3 className="section-label mt-2">Meeting preferences</h3>
        <Preferences />
      </PopoverContent>
    </Popover>
  );
}
