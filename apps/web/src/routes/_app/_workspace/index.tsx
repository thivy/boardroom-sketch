import { SessionLibrary } from "@app/features/sketchbook/client";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_workspace/")({ component: LibraryRoute });

function LibraryRoute() {
  return (
    <SessionLibrary
      openMeeting={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
    />
  );
}
