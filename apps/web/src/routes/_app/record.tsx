import { RecordPage } from "@app/features/captions/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/record")({ component: RecordRoute });

function RecordRoute() {
  const navigate = useNavigate();
  return (
    <RecordPage
      openLink={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
      onStarted={(id) =>
        void navigate({ to: "/meetings/$meetingId", params: { meetingId: String(id) } })
      }
      secondary={
        <p className="text-sm text-muted-foreground">
          Not in a meeting?{" "}
          <Link
            to="/sample"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Watch a sample one
          </Link>
          , or choose{" "}
          <Link to="/" className="font-medium text-foreground hover:underline">
            Think aloud
          </Link>{" "}
          in your sketchbook to speak or type on your own.
        </p>
      }
    />
  );
}
