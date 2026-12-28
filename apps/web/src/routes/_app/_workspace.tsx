import { WorkspaceCapture } from "@app/features/captions/client";
import { Workspace } from "@app/features/sketchbook/client";
import { ErrorBoundary } from "@app/features/shared/client";
import { createFileRoute, Link, Outlet, useMatchRoute, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_workspace")({ component: WorkspaceRoute });

function WorkspaceRoute() {
  const navigate = useNavigate();
  const matches = useMatchRoute();
  const open = (id: number) =>
    void navigate({ to: "/meetings/$meetingId", params: { meetingId: String(id) } });

  return (
    <Workspace
      active={
        matches({ to: "/actions" })
          ? "actions"
          : matches({ to: "/ideas" })
            ? "prototypes"
            : matches({ to: "/agent-models" })
              ? "agentModels"
              : "library"
      }
      capture={
        <ErrorBoundary label="Add to workspace">
          <WorkspaceCapture
            open={open}
            record={<Link to="/record" />}
            sample={<Link to="/sample" />}
          />
        </ErrorBoundary>
      }
      library={<Link to="/" activeOptions={{ exact: true }} />}
      actions={<Link to="/actions" />}
      prototypes={<Link to="/ideas" />}
      agentModels={<Link to="/agent-models" />}
    >
      <Outlet />
    </Workspace>
  );
}
