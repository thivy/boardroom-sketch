import { NotePrototypes, openPoc } from "@app/features/pocs/client";
import { returnToNotes } from "@app/features/shared/client";
import { useLibrary } from "@app/features/sketchbook/client";
import { NotePage } from "@app/features/visual-notes/client";
import { useWorkspaces } from "@app/features/workspaces/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { openNote } from "../_app";

export const Route = createFileRoute("/_app/notes/$noteId")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { pin?: string; photo?: string; folderId?: number; occurrenceId?: number } => ({
    pin: typeof search.pin === "string" ? search.pin : undefined,
    photo: typeof search.photo === "string" ? search.photo : undefined,
    folderId: typeof search.folderId === "number" ? search.folderId : undefined,
    occurrenceId: typeof search.occurrenceId === "number" ? search.occurrenceId : undefined,
  }),
  component: VisualNoteRoute,
});

function VisualNoteRoute() {
  const { noteId } = Route.useParams();
  const { pin, photo, folderId, occurrenceId } = Route.useSearch();
  const navigate = useNavigate();
  const folders = useWorkspaces();
  const library = useLibrary();
  return (
    <NotePage
      key={`${noteId}:${pin}:${photo}`}
      id={noteId}
      initialPin={pin}
      initialPhoto={photo}
      folders={folders.data ?? []}
      pages={library.data ?? []}
      openNote={openNote}
      openPoc={openPoc}
      openMeeting={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
      from={{ folderId, occurrenceId }}
      home={(parent) => {
        if (!parent) return void navigate({ to: "/" });
        if ("folderId" in parent)
          return void navigate({
            to: "/workspaces/$workspaceId",
            params: { workspaceId: String(parent.folderId) },
          });
        returnToNotes(parent.occurrenceId);
        void navigate({
          to: "/meetings/$meetingId",
          params: { meetingId: String(parent.occurrenceId) },
        });
      }}
      prototypes={(props) => <NotePrototypes {...props} />}
    />
  );
}
