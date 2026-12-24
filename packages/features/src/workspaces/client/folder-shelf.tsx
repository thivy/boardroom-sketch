import type { Workspace } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import { FolderPlusIcon } from "lucide-react";
import { cloneElement, type ReactElement } from "react";
import { friendlyDay, plural } from "../../shared/client/format";
import { useCreateWorkspace, useWorkspaces } from "./use-workspaces";

type FolderShelfProps = {
  countExtras: (id: number) => number;
  openLink: (id: number) => ReactElement<Record<string, unknown>>;
  onCreated: (id: number) => void;
};

function Folder({ workspace, extras }: { workspace: Workspace; extras: number }) {
  const tints = [
    "from-[#b0dafa] to-[#6995de]",
    "from-[#cfbef5] to-[#9675ce]",
    "from-[#b5e6d9] to-[#4ea99c]",
    "from-[#f8cfaa] to-[#de936d]",
  ];
  return (
    <>
      <span className="relative block h-9 w-11 shrink-0" aria-hidden="true">
        <span className="absolute inset-0 rounded-md bg-[#648aca] [clip-path:polygon(0_0,36%_0,47%_14%,100%_14%,100%_100%,0_100%)]" />
        {workspace.occurrenceIds.slice(0, 2).map((id, i) => (
          <span
            key={id}
            className={`absolute inset-x-1 bottom-1 h-6 rounded bg-[#fdfdff] shadow-control transition-transform duration-300 ${i === 0 ? "-rotate-6 motion-safe:group-hover:-translate-y-1" : "rotate-3 motion-safe:group-hover:-translate-y-0.5"}`}
          />
        ))}
        <span
          className={`absolute inset-x-0 bottom-0 h-6 rounded-md bg-linear-to-b shadow-control ring-1 ring-white/35 transition-transform duration-300 motion-safe:group-hover:translate-y-0.5 ${tints[(workspace.id - 1) % tints.length]}`}
        />
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate text-sm font-semibold" title={workspace.title}>
          {workspace.title || "Untitled folder"}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {plural(workspace.occurrenceIds.length + extras, "item")} · Updated{" "}
          {friendlyDay(workspace.updatedAt).toLowerCase()}
        </span>
      </span>
    </>
  );
}

export function FolderShelf({ openLink, onCreated, countExtras }: FolderShelfProps) {
  const workspaces = useWorkspaces();
  const create = useCreateWorkspace();
  const make = () => create.mutate(undefined, { onSuccess: ({ id }) => onCreated(id) });
  const failed = workspaces.error ?? create.error;

  return (
    <Collapsible defaultOpen>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">
          {workspaces.data?.length ? (
            <CollapsibleTrigger className="gap-2">Folders</CollapsibleTrigger>
          ) : (
            "Folders"
          )}
        </h2>
        <Button size="sm" variant="secondary" onClick={make} disabled={create.isPending}>
          <FolderPlusIcon /> New folder
        </Button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {failed.message}
        </p>
      )}
      {workspaces.data?.length === 0 && (
        <p className="mt-1 text-[13px] text-muted-foreground">
          Group meetings, thoughts and visual notes by project, customer or topic.
        </p>
      )}
      {!!workspaces.data?.length && (
        <CollapsiblePanel>
          <ul className="grid gap-2 px-1 pt-3 pb-1 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
            {workspaces.data?.map((workspace) => (
              <li key={workspace.id}>
                {cloneElement(
                  openLink(workspace.id),
                  {
                    className:
                      "group flex min-w-0 items-center gap-3 rounded-xl bg-muted/50 p-3 outline-offset-2 transition-colors hover:bg-muted",
                  },
                  <Folder workspace={workspace} extras={countExtras(workspace.id)} />,
                )}
              </li>
            ))}
          </ul>
        </CollapsiblePanel>
      )}
    </Collapsible>
  );
}
