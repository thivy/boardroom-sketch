import { NotePrototypes, openPoc } from "@app/features/pocs/client";
import { returnToNotes } from "@app/features/shared/client";
import { useLibrary } from "@app/features/sketchbook/client";
import { NotePage } from "@app/features/visual-notes/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { openNote } from "../_app";

export const Route = createFileRoute("/_app/notes/$noteId")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { pin?: string; photo?: string; occurrenceId?: number } => ({
    pin: typeof search.pin === "string" ? search.pin : undefined,
    photo: typeof search.photo === "string" ? search.photo : undefined,
    occurrenceId: typeof search.occurrenceId === "number" ? search.occurrenceId : undefined,
  }),
  component: VisualNoteRoute,
});

function VisualNoteRoute() {
  const { noteId } = Route.useParams();
  const { pin, photo, occurrenceId } = Route.useSearch();
  const navigate = useNavigate();
  const library = useLibrary("connections");
  return (
    <NotePage
      key={`${noteId}:${pin}:${photo}`}
      id={noteId}
      initialPin={pin}
      initialPhoto={photo}
      pages={library.data ?? []}
      openNote={openNote}
      openPoc={openPoc}
      openMeeting={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
      from={occurrenceId}
      home={(parent) => {
        if (!parent) return void navigate({ to: "/" });
        returnToNotes(parent);
        void navigate({
          to: "/meetings/$meetingId",
          params: { meetingId: String(parent) },
        });
      }}
      prototypes={(props) => <NotePrototypes {...props} />}
    />
  );
}
