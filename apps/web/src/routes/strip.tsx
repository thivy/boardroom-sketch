import { LiveStrip } from "@app/features/captions/client";
import { LatestNews } from "@app/features/graph/client";
import { hideStrip, showApp } from "@app/features/shared/client";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/strip")({
  component: () => (
    <LiveStrip open={showApp} hide={hideStrip} news={(id) => <LatestNews occurrenceId={id} />} />
  ),
});
