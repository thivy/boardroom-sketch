import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { PlusIcon } from "lucide-react";
import { useCreateWorkspace, usePlaceMeeting, useWorkspaces } from "./use-workspaces";

/** Which workspaces a meeting is in, for its own page. */
export function AddToWorkspace({ occurrenceId, title }: { occurrenceId: number; title: string }) {
  const workspaces = useWorkspaces();
  const place = usePlaceMeeting();
  const create = useCreateWorkspace();
  const failed = place.error ?? create.error;
  return (
    <>
      <h3 className="text-[13px] font-semibold">Workspaces</h3>
      <div className="grid max-h-40 gap-0.5 overflow-y-auto">
        {workspaces.data?.map((workspace) => {
          const inside = workspace.occurrenceIds.includes(occurrenceId);
          return (
            <label
              key={workspace.id}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-[13.5px] hover:bg-foreground/5"
            >
              <Checkbox
                checked={inside}
                disabled={place.isPending}
                onCheckedChange={() =>
                  place.mutate({ id: workspace.id, occurrenceId, inside: !inside })
                }
              />
              <span className="truncate">{workspace.title || "Untitled workspace"}</span>
            </label>
          );
        })}
      </div>
      <Button
        size="xs"
        variant="ghost"
        className="w-fit"
        disabled={create.isPending}
        onClick={() =>
          create.mutate(title, {
            onSuccess: ({ id }) => place.mutate({ id, occurrenceId, inside: true }),
          })
        }
      >
        <PlusIcon /> New workspace with this meeting
      </Button>
      {failed && (
        <p role="alert" className="text-[13px] text-red-pencil">
          {failed.message}
        </p>
      )}
    </>
  );
}
