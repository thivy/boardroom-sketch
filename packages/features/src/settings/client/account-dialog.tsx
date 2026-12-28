import { Button } from "@app/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@app/ui/components/dialog";
import { LoaderCircleIcon } from "@app/ui/components/icons";
import { closeAccountQuestion, useAccountNeed } from "@app/features/shared/client/account-need";
import { AccountPicker, Avatar } from "@app/features/settings/client/account-picker";
import {
  useAccountActions,
  useAccounts,
  type AccountsView,
} from "@app/features/settings/client/use-accounts";

const TITLES: Partial<Record<NonNullable<AccountsView["problem"]>["code"], string>> = {
  changed: "Your GitHub CLI uses another account now",
  missing: "That account is gone from the GitHub CLI",
  expired: "Your account needs to sign in again",
};

/** One account needs a yes, not a list. */
function OneAccount({ view }: { view: AccountsView }) {
  const [account] = view.accounts;
  const { choose } = useAccountActions();
  return (
    <div className="grid gap-5">
      <div className="flex items-center gap-3">
        <Avatar login={account.login} host={account.host} className="size-11 text-sm" />
        <div>
          <p className="font-ink text-xl font-medium text-ink">Use {account.login}?</p>
          <p className="text-[13px] text-muted-foreground">
            {account.source === "environment"
              ? "From a token in your environment"
              : "From GitHub CLI"}
          </p>
        </div>
      </div>
      {choose.isError && (
        <p role="alert" className="text-destructive">
          {choose.error.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          size="lg"
          disabled={choose.isPending}
          onClick={() =>
            choose.mutate({ mode: "cli" }, { onSuccess: () => closeAccountQuestion(true) })
          }
        >
          {choose.isPending && <LoaderCircleIcon className="animate-spin" />}
          Use {account.login}
        </Button>
        <Button size="lg" variant="ghost" onClick={() => closeAccountQuestion(false)}>
          Not now
        </Button>
      </div>
    </div>
  );
}

/** Asks which GitHub account to use, the first time something needs one and whenever that changes. */
export function AccountDialog() {
  const open = useAccountNeed((state) => state.open);
  const accounts = useAccounts();
  const view = accounts.data;
  const single = view?.accounts.length === 1 && view.accounts[0].state === "ok";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeAccountQuestion(false)}>
      <DialogContent className="max-w-md text-sm">
        <DialogTitle className="font-ink text-2xl leading-tight font-medium text-ink">
          {(view?.problem && TITLES[view.problem.code]) || "Which GitHub account?"}
        </DialogTitle>
        <DialogDescription className="text-muted-foreground">
          What is said in a meeting is sent to GitHub Copilot as this account only when you ask for
          something that needs it, or turn the live graph on.
        </DialogDescription>
        {!view && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" /> Asking the GitHub CLI…
          </p>
        )}
        {view &&
          (single ? (
            <OneAccount view={view} />
          ) : (
            <AccountPicker view={view} onChosen={() => closeAccountQuestion(true)} />
          ))}
      </DialogContent>
    </Dialog>
  );
}
