import type { Workspace } from "@app/contracts";
import { Input } from "@app/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { editTitle } from "./title-editor";

/** A title that is an input: click it, type, and it saves by itself. */
export function WorkspaceTitle({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();

  return (
    <Input
      aria-label="Workspace title"
      placeholder="Untitled workspace"
      defaultValue={workspace.title}
      maxLength={200}
      onChange={(event) => editTitle(queryClient, workspace.id, event.currentTarget.value)}
      className="font-ink h-14 min-w-0 rounded-xl border-transparent bg-transparent px-2 -ml-2 text-4xl font-medium text-ink hover:bg-secondary/60 focus-visible:bg-secondary/60 md:text-4xl"
    />
  );
}
