import type { Workspace } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { ArrowUpRightIcon, PlusIcon } from "lucide-react";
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

function Folder({ workspace }: { workspace: Workspace }) {
  const tints = [
    "from-[#b0dafa] to-[#6995de]",
    "from-[#cfbef5] to-[#9675ce]",
    "from-[#b5e6d9] to-[#4ea99c]",
    "from-[#f8cfaa] to-[#de936d]",
  ];
  return (
    <span className="block">
      <span className="relative mx-auto block h-40" aria-hidden="true">
        <span className="absolute inset-0 rounded-xl bg-[#648aca] [clip-path:polygon(0_0,36%_0,43%_10%,100%_10%,100%_100%,0_100%)]" />
        {workspace.occurrenceIds.slice(0, 2).map((id, i) => (
          <span
            key={id}
            className={`absolute inset-x-4 bottom-4 h-29 rounded-lg bg-[#fdfdff] shadow-control transition-transform duration-300 ${i === 0 ? "-rotate-3 motion-safe:group-hover:-translate-y-3" : "rotate-3 motion-safe:group-hover:-translate-y-1.5"}`}
          />
        ))}
        <span
          className={`absolute inset-x-0 bottom-0 flex h-28 items-end justify-between rounded-xl bg-linear-to-b p-4 text-sm font-semibold text-[#15273d] shadow-panel ring-1 ring-white/35 transition-transform duration-300 motion-safe:group-hover:translate-y-0.5 ${tints[(workspace.id - 1) % tints.length]}`}
        >
          {plural(workspace.occurrenceIds.length, "meeting")}
          <ArrowUpRightIcon className="size-4" />
        </span>
      </span>
      <span className="mt-3 grid gap-1 px-1">
        <span className="truncate text-sm font-semibold">
          {workspace.title || "Untitled workspace"}
        </span>
        <span className="text-[13px] text-muted-foreground">
          Updated {friendlyDay(workspace.updatedAt).toLowerCase()}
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
        <div className="workspace">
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
          <ul className="grid gap-x-6 gap-y-8 pt-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]">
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
