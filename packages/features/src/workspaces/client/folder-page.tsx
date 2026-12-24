import type { Workspace } from "@app/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@app/ui/components/alert-dialog";
import { Button } from "@app/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { AppHeader } from "../../app-header";
import { request } from "../../shared/client/api-request";
import { displayFolder, usePlaceMeeting, workspaceKey, WORKSPACES_KEY } from "./use-workspaces";
import { WorkspaceTitle } from "./workspace-title";

type FolderPageProps = {
  id: number;
  hasVisuals: boolean;
  addVisual: ReactNode;
  backLink: ReactElement;
  onDeleted: () => Promise<void>;
  meetings: (options: { ids: number[]; onRemove: (occurrenceId: number) => void }) => ReactNode;
  picker: (options: { ids: number[]; onAdd: (occurrenceId: number) => void }) => ReactNode;
};

export function FolderPage({
  id,
  backLink,
  onDeleted,
  meetings,
  picker,
  addVisual,
  hasVisuals,
}: FolderPageProps) {
  const queryClient = useQueryClient();
  const place = usePlaceMeeting();
  const workspace = useQuery({
    queryKey: workspaceKey(id),
    queryFn: () => request<Workspace>(`/api/workspaces/item?id=${id}`),
    select: displayFolder,
    refetchOnMount: "always",
  });
  const remove = useMutation({
    mutationFn: () => request(`/api/workspaces/item?id=${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await onDeleted();
      await queryClient.invalidateQueries({ queryKey: ["visual-notes"] });
      queryClient.removeQueries({ queryKey: workspaceKey(id), type: "inactive" });
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY, exact: true });
    },
  });
  const ids = workspace.data?.occurrenceIds ?? [];
  const add = (occurrenceId: number) => place.mutate({ id, occurrenceId, inside: true });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title={backLink}>
        {workspace.data && (
          <>
            {picker({ ids, onAdd: add })}
            {addVisual}
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button variant="ghost" size="icon-sm" aria-label="Delete this folder">
                    <Trash2Icon />
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this folder?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Meetings and thoughts stay in the library. Notes with no other home can be
                    attached from another folder or session using Attach unfiled note.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction
                    data-agent-confirm={`Deletes the folder ${workspace.data.title} but keeps its sessions`}
                    action={() => remove.mutateAsync()}
                  >
                    Delete folder
                  </AlertDialogAction>
                </AlertDialogFooter>
                {remove.isError && (
                  <p role="alert" className="text-sm text-destructive">
                    {remove.error.message}
                  </p>
                )}
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </AppHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="workspace grid grid-cols-[minmax(0,1fr)] gap-6 pt-6">
          {workspace.isError && (
            <div role="alert" className="grid justify-items-start gap-3">
              <p className="text-xl font-semibold tracking-tight">Could not open this folder</p>
              <p>{workspace.error.message}</p>
            </div>
          )}
          {place.isError && (
            <p role="alert" className="text-sm text-red-pencil">
              {place.error.message}
            </p>
          )}
          {workspace.data && (
            <>
              <WorkspaceTitle workspace={workspace.data} />
              {ids.length > 0 || hasVisuals ? (
                meetings({
                  ids,
                  onRemove: (occurrenceId) => place.mutate({ id, occurrenceId, inside: false }),
                })
              ) : (
                <div className="panel-surface grid justify-items-start gap-4 p-6">
                  <p className="text-lg font-semibold tracking-tight">This folder is empty</p>
                  <p className="max-w-md text-sm text-muted-foreground">
                    Add sessions or a visual note. They can belong to more than one folder.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
