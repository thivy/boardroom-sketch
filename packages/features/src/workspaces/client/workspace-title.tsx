import type { Workspace } from "@app/contracts";
import { Input } from "@app/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { editTitle } from "./title-editor";

/** A title that is an input: click it, type, and it saves by itself. */
export function WorkspaceTitle({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();

  return (
    <Input
      variant="bare"
      aria-label="Workspace title"
      placeholder="Untitled workspace"
      defaultValue={workspace.title}
      maxLength={200}
      onChange={(event) => editTitle(queryClient, workspace.id, event.currentTarget.value)}
      className="-ml-2 h-12 rounded-control px-2 text-2xl font-semibold tracking-tight transition-colors hover:bg-muted focus-visible:bg-well focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}
