import { NewItem, useSay } from "@app/features/captions/client";
import { Workspace } from "@app/features/sketchbook/client";
import { ErrorBoundary } from "@app/features/shared/client";
import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_workspace")({ component: WorkspaceRoute });

function WorkspaceRoute() {
  const navigate = useNavigate();
  const say = useSay();
  const open = (id: number) =>
    void navigate({ to: "/meetings/$meetingId", params: { meetingId: String(id) } });
  const think = () =>
    say.mutate(
      {},
      {
        onSuccess: ({ session }) => open(session.occurrenceId),
      },
    );

  return (
    <Workspace
      newItem={
        <ErrorBoundary label="New item">
          <NewItem open={open} />
        </ErrorBoundary>
      }
      record={<Link to="/record" />}
      sample={<Link to="/sample" />}
      library={<Link to="/" activeOptions={{ exact: true }} />}
      actions={<Link to="/actions" />}
      prototypes={<Link to="/ideas" />}
      agentModels={<Link to="/agent-models" />}
      onThink={think}
      opening={say.isPending}
      error={say.error?.message}
    >
      <Outlet />
    </Workspace>
  );
}
