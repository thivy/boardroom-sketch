import { usePreferences, useUpdatePreferences } from "@app/features/settings/client";
import { ActionsPage } from "@app/features/sketchbook/client";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_workspace/actions")({ component: ActionsRoute });

function ActionsRoute() {
  const preferences = usePreferences();
  const update = useUpdatePreferences();
  return (
    <ActionsPage
      me={preferences.data?.me}
      onMe={(me) => update.mutate({ me })}
      openMeeting={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
    />
  );
}
