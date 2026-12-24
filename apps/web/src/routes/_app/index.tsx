import { useSay } from "@app/features/captions/client";
import { Begin, SayOneThing, SessionLibrary } from "@app/features/sketchbook/client";
import { FolderShelf } from "@app/features/workspaces/client";
import { useNotes } from "@app/features/visual-notes/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/")({ component: HomeRoute });

function HomeRoute() {
  const navigate = useNavigate();
  const say = useSay();
  const notes = useNotes();
  const think = (line: { text?: string }) =>
    say.mutate(line, {
      onSuccess: ({ session }) =>
        void navigate({
          to: "/meetings/$meetingId",
          params: { meetingId: String(session.occurrenceId) },
        }),
    });

  return (
    <div className="h-full overflow-y-auto">
      <Begin
        record={<Link to="/record" />}
        sample={<Link to="/sample" />}
        onThink={() => think({})}
        opening={say.isPending}
        error={say.error?.message}
      >
        <SayOneThing keeping={say.isPending} keep={(text) => think({ text })} />
      </Begin>
      <div className="workspace pt-7">
        <SessionLibrary
          openMeeting={(id) => (
            <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
          )}
          folders={
            <FolderShelf
              countExtras={(id) => notes.data?.filter((n) => n.folderIds.includes(id)).length ?? 0}
              openLink={(id) => (
                <Link to="/workspaces/$workspaceId" params={{ workspaceId: String(id) }} />
              )}
              onCreated={(id) =>
                void navigate({
                  to: "/workspaces/$workspaceId",
                  params: { workspaceId: String(id) },
                })
              }
            />
          }
        />
      </div>
    </div>
  );
}
