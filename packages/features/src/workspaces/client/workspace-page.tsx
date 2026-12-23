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
import { usePlaceMeeting, workspaceKey, WORKSPACES_KEY } from "./use-workspaces";
import { WorkspaceTitle } from "./workspace-title";

export type WorkspacePageProps = {
  id: number;
  backLink: ReactElement;
  onDeleted: () => void;
  /** The meetings themselves, which the sketchbook knows how to draw. */
  meetings: (options: { ids: number[]; onRemove: (occurrenceId: number) => void }) => ReactNode;
  /** Chooses meetings to put in it. */
  picker: (options: { ids: number[]; onAdd: (occurrenceId: number) => void }) => ReactNode;
};

/** One workspace: its name, and the meetings that belong together in it. */
export function WorkspacePage({ id, backLink, onDeleted, meetings, picker }: WorkspacePageProps) {
  const queryClient = useQueryClient();
  const place = usePlaceMeeting();
  const workspace = useQuery({
    queryKey: workspaceKey(id),
    queryFn: () => request<Workspace>(`/api/workspaces/item?id=${id}`),
    refetchOnMount: "always",
  });
  const remove = useMutation({
    mutationFn: () => request(`/api/workspaces/item?id=${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      onDeleted();
      queryClient.removeQueries({ queryKey: workspaceKey(id) });
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY, exact: true });
    },
  });
  const ids = workspace.data?.occurrenceIds ?? [];
  const add = (occurrenceId: number) => place.mutate({ id, occurrenceId, inside: true });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="Workspace">
        {workspace.data && (
          <>
            {ids.length > 0 && picker({ ids, onAdd: add })}
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button variant="ghost" size="icon-sm" aria-label="Delete this workspace">
                    <Trash2Icon />
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this workspace?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Only the folder goes. The meetings in it stay in your sketchbook.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction action={() => remove.mutateAsync()}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </AppHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-5xl gap-8 px-8 pt-8 pb-20">
          {workspace.isError && (
            <div role="alert" className="grid justify-items-start gap-3">
              <p className="font-pencil text-4xl">This workspace is not here</p>
              {backLink}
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
              {ids.length > 0 ? (
                meetings({
                  ids,
                  onRemove: (occurrenceId) => place.mutate({ id, occurrenceId, inside: false }),
                })
              ) : (
                <div className="grid justify-items-start gap-4 rounded-3xl border border-dashed border-graphite/50 p-8">
                  <p className="font-pencil text-4xl leading-none">Bring in the first meeting</p>
                  <p className="max-w-md text-sm text-muted-foreground">
                    Meetings that belong together are easier to follow side by side. They stay in
                    your sketchbook too.
                  </p>
                  {picker({ ids, onAdd: add })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
