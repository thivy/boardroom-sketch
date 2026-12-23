import { SampleMeeting } from "@app/features/sketchbook/client";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/sample")({
  component: () => <SampleMeeting recordLink={<Link to="/record" />} />,
});
