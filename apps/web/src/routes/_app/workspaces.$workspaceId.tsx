import { PagePicker, SessionLibrary } from "@app/features/sketchbook/client";
import { FolderPage } from "@app/features/workspaces/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";

export const Route = createFileRoute("/_app/workspaces/$workspaceId")({
  component: FolderRoute,
});

function FolderRoute() {
  const { workspaceId } = Route.useParams();
  const navigate = useNavigate();
  return (
    <FolderPage
      key={workspaceId}
      id={Number(workspaceId)}
      backLink={
        <Link
          to="/"
          className="flex items-center gap-1 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronLeftIcon className="size-4" /> Workspace
        </Link>
      }
      onDeleted={() => navigate({ to: "/", replace: true })}
      meetings={(folder) => (
        <SessionLibrary
          folder={folder}
          openMeeting={(id) => (
            <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
          )}
        />
      )}
      picker={({ ids, onAdd }) => <PagePicker ids={ids} onAdd={onAdd} />}
    />
  );
}
