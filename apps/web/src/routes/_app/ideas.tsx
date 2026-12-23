import { AppHeader } from "@app/features/app-header";
import { PocGallery } from "@app/features/pocs/client";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/ideas")({ component: IdeasRoute });

function IdeasRoute() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="Prototypes" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-8 pt-8 pb-20">
          <PocGallery
            openMeeting={(id) => (
              <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
            )}
          />
        </div>
      </div>
    </div>
  );
}
