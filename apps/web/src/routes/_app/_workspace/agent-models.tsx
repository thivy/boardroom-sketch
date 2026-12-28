import { AgentModels } from "@app/features/settings/client";
import { ErrorBoundary } from "@app/features/shared/client";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_workspace/agent-models")({
  component: AgentModelsRoute,
});

function AgentModelsRoute() {
  return (
    <ErrorBoundary label="Agent models">
      <AgentModels />
    </ErrorBoundary>
  );
}
