import { PocGallery } from "@app/features/pocs/client";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_workspace/ideas")({ component: IdeasRoute });

function IdeasRoute() {
  return (
    <PocGallery
      openMeeting={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
    />
  );
}
