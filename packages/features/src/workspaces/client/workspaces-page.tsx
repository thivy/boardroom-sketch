import type { Workspace } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { PlusIcon } from "lucide-react";
import { cloneElement, type ReactElement } from "react";
import { AppHeader } from "../../app-header";
import { friendlyDay, plural } from "../../shared/client/format";
import { useCreateWorkspace, useWorkspaces } from "./use-workspaces";

export type WorkspacesPageProps = {
  /** The link the app builds with its router; the page renders each workspace inside it. */
  openLink: (id: number) => ReactElement<Record<string, unknown>>;
  /** Called after a workspace is made, so the app can open it. */
  onCreated: (id: number) => void;
};

/** A folder with as many sheets sticking out of it as there are meetings inside, up to four. */
function Folder({ workspace }: { workspace: Workspace }) {
  const sheets = Math.min(4, workspace.occurrenceIds.length);
  return (
    <span className="relative block h-36">
      {Array.from({ length: sheets }, (_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className="ruled absolute inset-x-5 top-0 h-28 rounded-xl border bg-card transition-transform duration-300 group-hover:-translate-y-1.5"
          style={{ rotate: `${(index - (sheets - 1) / 2) * 2.4}deg`, top: index * 3 }}
        />
      ))}
      <span className="panel-surface absolute inset-x-0 bottom-0 grid h-26 content-end gap-1 px-5 py-4">
        <span className="truncate text-base font-semibold tracking-tight">
          {workspace.title || "Untitled workspace"}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {workspace.occurrenceIds.length === 0
            ? "Nothing in it yet"
            : plural(workspace.occurrenceIds.length, "meeting")}
          , changed {friendlyDay(workspace.updatedAt).toLowerCase()}
        </span>
      </span>
    </span>
  );
}

export function WorkspacesPage({ openLink, onCreated }: WorkspacesPageProps) {
  const workspaces = useWorkspaces();
  const create = useCreateWorkspace();
  const make = () => create.mutate(undefined, { onSuccess: ({ id }) => onCreated(id) });
  const failed = workspaces.error ?? create.error;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="Workspaces">
        <Button size="sm" onClick={make} disabled={create.isPending}>
          <PlusIcon /> New workspace
        </Button>
      </AppHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-8 pt-10 pb-20">
          {failed && (
            <p role="alert" className="pb-6 text-sm text-red-pencil">
              {failed.message}
            </p>
          )}
          {workspaces.data?.length === 0 && (
            <div className="panel-surface mx-auto mt-[10vh] grid max-w-lg justify-items-start gap-4 p-6">
              <p className="text-xl font-semibold tracking-tight">
                Keep meetings that belong together
              </p>
              <p className="max-w-md text-muted-foreground">
                A project, a customer, a hiring round. You never need one to record: meetings can be
                put in later, from their own page.
              </p>
              <Button size="lg" onClick={make} disabled={create.isPending}>
                Make the first one
              </Button>
            </div>
          )}
          <ul className="grid gap-x-8 gap-y-10 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]">
            {workspaces.data?.map((workspace) => (
              <li key={workspace.id}>
                {cloneElement(
                  openLink(workspace.id),
                  { className: "group block rounded-2xl outline-offset-4" },
                  <Folder workspace={workspace} />,
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
