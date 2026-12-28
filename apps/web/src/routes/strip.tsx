import { LiveStrip } from "@app/features/captions/client";
import { LatestNews } from "@app/features/graph/client";
import { ErrorBoundary, hideStrip, showApp } from "@app/features/shared/client";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/strip")({
  component: () => (
    <ErrorBoundary label="Recording strip" onClose={hideStrip}>
      <LiveStrip
        open={showApp}
        hide={hideStrip}
        news={(id) => (
          <ErrorBoundary key={id} label="Latest update">
            <LatestNews occurrenceId={id} />
          </ErrorBoundary>
        )}
      />
    </ErrorBoundary>
  ),
});
