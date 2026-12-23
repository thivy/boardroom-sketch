import { PageGrid, PagePicker } from "@app/features/sketchbook/client";
import { WorkspacePage } from "@app/features/workspaces/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/workspaces/$workspaceId")({
  component: WorkspaceRoute,
});

// The workspace keeps the list of meetings; the sketchbook knows how to draw them.
function WorkspaceRoute() {
  const { workspaceId } = Route.useParams();
  const navigate = useNavigate();
  return (
    <WorkspacePage
      key={workspaceId}
      id={Number(workspaceId)}
      backLink={
        <Link to="/workspaces" className="underline underline-offset-4">
          All workspaces
        </Link>
      }
      onDeleted={() => void navigate({ to: "/workspaces" })}
      meetings={({ ids, onRemove }) => (
        <PageGrid
          ids={ids}
          onRemove={onRemove}
          openMeeting={(id) => (
            <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
          )}
        />
      )}
      picker={({ ids, onAdd }) => <PagePicker ids={ids} onAdd={onAdd} />}
    />
  );
}
