import type { GitHubAccount } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { CheckIcon, CopyIcon, LoaderCircleIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "@app/ui/components/toast";
import { initials } from "../../shared/client/format";
import { useAccountActions, type AccountsView } from "./use-accounts";

export function Avatar({
  login,
  host,
  className,
}: {
  login: string;
  host: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-[11px] font-semibold",
        className,
      )}
    >
      {initials(login)}
      {host === "github.com" && !login.includes(" ") && (
        <img
          src={`https://github.com/${encodeURIComponent(login)}.png?size=64`}
          alt=""
          className="absolute inset-0 size-full object-cover"
          onError={(event) => event.currentTarget.remove()}
        />
      )}
    </span>
  );
}

/** A command to run in a terminal, with a button that copies it. */
export function Command({ children }: { children: string }) {
  return (
    <span className="flex items-center justify-between gap-2 rounded-xl bg-secondary py-1.5 pr-1.5 pl-3 font-mono text-[12.5px]">
      {children}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Copy ${children}`}
        onClick={() => {
          void navigator.clipboard.writeText(children);
          toast("Copied");
        }}
      >
        <CopyIcon />
      </Button>
    </span>
  );
}

function access(account: AccountsView["accounts"][number], checking: boolean) {
  if (account.state === "expired") return { text: "Needs to sign in again", tone: "text-amber" };
  if (!account.copilot) return { text: checking ? "Checking…" : "", tone: "text-muted-foreground" };
  if (account.copilot.state === "ready") return { text: "Ready", tone: "text-ok" };
  if (account.copilot.state === "no_copilot") {
    return { text: "No Copilot here", tone: "text-muted-foreground" };
  }
  return {
    text: account.copilot.state === "signed_out" ? "Needs to sign in again" : "Could not check",
    tone: "text-amber",
  };
}

const sameAs = (a: { host: string; login: string }) => (b: { host: string; login: string }) =>
  a.host === b.host && a.login === b.login;

/** What to do when there is nothing to pick from. It goes away by itself once there is. */
function NothingYet({ installed }: { installed: boolean }) {
  return (
    <div className="grid gap-3">
      <p>
        {installed
          ? "The GitHub CLI is installed but not signed in. Run this in a terminal, and this page will notice."
          : "Boardroom Sketch uses the GitHub CLI to sign in to Copilot, and it is not on this computer yet."}
      </p>
      {installed ? (
        <Command>gh auth login</Command>
      ) : (
        <a
          href="https://cli.github.com"
          target="_blank"
          rel="noreferrer"
          className="w-fit font-medium underline underline-offset-4"
        >
          Get the GitHub CLI
        </a>
      )}
      <p className="flex items-center gap-2 text-muted-foreground">
        <LoaderCircleIcon className="size-3.5 animate-spin" />
        Looking for an account. Recording works without one.
      </p>
    </div>
  );
}

export function AccountPicker({ view, onChosen }: { view: AccountsView; onChosen?: () => void }) {
  const { choose, check } = useAccountActions();
  if (view.accounts.length === 0) return <NothingYet installed={view.installed} />;

  const active = view.accounts.find((account) => account.active);
  const { choice } = view;
  const expired = view.accounts.filter((account) => account.state === "expired");
  const pick = (next: Parameters<typeof choose.mutate>[0]) =>
    choose.mutate(next, { onSuccess: () => onChosen?.() });

  const row = (
    key: string,
    checked: boolean,
    onClick: () => void,
    account: GitHubAccount | undefined,
    label: string,
    note: string,
    status?: { text: string; tone: string },
  ) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={choose.isPending || account?.state === "expired"}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-muted disabled:opacity-60",
        checked && "bg-secondary",
      )}
    >
      {account && <Avatar login={account.login} host={account.host} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{note}</span>
      </span>
      {status?.text && <span className={cn("text-xs", status.tone)}>{status.text}</span>}
      <CheckIcon className={cn("size-4 text-ink", !checked && "invisible")} />
    </button>
  );

  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label="GitHub account" className="grid gap-0.5">
        {active &&
          view.accounts.length > 1 &&
          row(
            "cli",
            choice?.mode === "cli",
            () => pick({ mode: "cli" }),
            active,
            "Same as GitHub CLI",
            `Now ${active.login}. You are asked before it follows a change.`,
          )}
        {view.accounts.map((account) =>
          row(
            `${account.host}/${account.login}`,
            choice?.mode === "specific"
              ? sameAs(choice)(account)
              : view.accounts.length === 1 && choice?.mode === "cli" && view.current !== null,
            () =>
              pick(
                view.accounts.length === 1
                  ? { mode: "cli" }
                  : { mode: "specific", host: account.host, login: account.login },
              ),
            account,
            account.login,
            [
              account.host !== "github.com" && account.host,
              account.source === "environment"
                ? "From your environment"
                : account.active && "Active in the CLI",
            ]
              .filter(Boolean)
              .join(" · ") || "github.com",
            access(account, check.isPending),
          ),
        )}
      </div>

      {expired.map((account) => (
        <Command key={account.login}>{`gh auth login --hostname ${account.host}`}</Command>
      ))}
      {view.ignoresEnvironmentToken && (
        <p className="text-xs text-muted-foreground">
          A GitHub token is set in your environment. It is ignored here; only the account you pick
          is used.
        </p>
      )}
      {(choose.isError || check.isError) && (
        <p role="alert" className="text-xs text-destructive">
          {(choose.error ?? check.error)?.message}
        </p>
      )}
      <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
        <span>Your terminal keeps its own account.</span>
        <Button
          variant="ghost"
          size="xs"
          disabled={check.isPending}
          onClick={() => check.mutate(true)}
        >
          <RefreshCwIcon className={check.isPending ? "animate-spin" : undefined} />
          Check again
        </Button>
      </div>
    </div>
  );
}
