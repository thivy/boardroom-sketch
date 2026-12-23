import { Field, FieldLabel } from "@app/ui/components/field";
import { Input } from "@app/ui/components/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { Switch } from "@app/ui/components/switch";
import { cn } from "@app/ui/lib/utils";
import { useIsMutating } from "@tanstack/react-query";
import { ChevronsUpDownIcon, CircleUserRoundIcon } from "lucide-react";
import { AccountPicker, Avatar } from "./account-picker";
import { useAccountActions, useAccounts } from "./use-accounts";
import { usePreferences, useUpdatePreferences } from "./use-preferences";

function Preferences() {
  const preferences = usePreferences();
  const update = useUpdatePreferences();
  if (!preferences.data) return null;
  const { autoPocs, signature } = preferences.data;
  return (
    <div className="grid gap-3 border-t pt-4">
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block font-medium">Build prototypes by itself</span>
          <span className="block text-xs text-muted-foreground">
            Up to three strong ideas a meeting. The button always works.
          </span>
        </span>
        <Switch
          size="sm"
          checked={autoPocs}
          onCheckedChange={(checked) => update.mutate({ autoPocs: checked })}
        />
      </label>
      <Field className="gap-1.5">
        <FieldLabel className="text-sm text-foreground">
          Your mark, for what you press to ink
        </FieldLabel>
        <Input
          variant="paper"
          key={signature ?? ""}
          defaultValue={signature ?? ""}
          placeholder="Your name or initials"
          maxLength={24}
          onBlur={(event) => {
            const next = event.currentTarget.value.trim() || null;
            if (next !== signature) update.mutate({ signature: next });
          }}
          className="font-pencil text-xl"
        />
      </Field>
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
        aria-label={current ? `GitHub account: ${current.login}` : "Choose a GitHub account"}
        className="flex w-full items-center gap-2.5 rounded-full py-1.5 pr-2 pl-1.5 text-left text-[13px] outline-none hover:bg-secondary focus-visible:outline-2"
      >
        <span className="relative">
          {current ? (
            <Avatar login={current.login} host={current.host} />
          ) : (
            <CircleUserRoundIcon className="size-7 p-1 text-muted-foreground" />
          )}
          <span
            className={cn(
              "absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-background",
              light,
            )}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{current?.login ?? "No account yet"}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {current
              ? "Copilot"
              : view?.problem?.code === "not_chosen"
                ? "Only needed for Copilot"
                : (view?.problem?.message ?? "Checking…")}
          </span>
        </span>
        <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="grid w-88 gap-4">
        <PopoverTitle className="font-ink text-lg font-medium text-ink">
          GitHub account
        </PopoverTitle>
        {view?.problem?.code === "changed" && (
          <p className="rounded-xl bg-amber/12 px-3 py-2 text-[13px]">
            {view.problem.message} Use it here too? Nothing is sent until you choose.
          </p>
        )}
        {view && <AccountPicker view={view} />}
        <Preferences />
      </PopoverContent>
    </Popover>
  );
}
