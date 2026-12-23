import { DesignSystem } from "@app/features/design-system/client";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/design-system")({
  head: () => ({ meta: [{ title: "Design system | Boardroom Sketch" }] }),
  component: DesignSystem,
});
