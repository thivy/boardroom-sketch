import { useSay } from "@app/features/captions/client";
import { Begin, SayOneThing, Sketchbook } from "@app/features/sketchbook/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/")({ component: HomeRoute });

function HomeRoute() {
  const navigate = useNavigate();
  const say = useSay();
  const think = (line: { text?: string }) =>
    say.mutate(line, {
      onSuccess: ({ session }) =>
        void navigate({
          to: "/meetings/$meetingId",
          params: { meetingId: String(session.occurrenceId) },
        }),
    });

  return (
    <Sketchbook
      openMeeting={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
      begin={
        <Begin
          record={<Link to="/record" />}
          sample={<Link to="/sample" />}
          onThink={() => think({})}
          opening={say.isPending}
          error={say.error?.message}
        >
          <SayOneThing keeping={say.isPending} keep={(text) => think({ text })} />
        </Begin>
      }
    />
  );
}
