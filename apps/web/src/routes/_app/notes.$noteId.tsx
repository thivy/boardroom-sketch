import { openPoc } from "@app/features/pocs/client";
import { useLibrary } from "@app/features/sketchbook/client";
import { NotePage, noteSessions, useNotes } from "@app/features/visual-notes/client";
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { openNote } from "@app/web/routes/_app";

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
  const notes = useNotes();
  const note = notes.data?.find((entry) => entry.id === noteId);
  if (notes.isPending) return null;
  if (note) {
    const sessions = noteSessions(note);
    const parent =
      occurrenceId && sessions.has(occurrenceId) ? occurrenceId : sessions.values().next().value;
    if (parent)
      return (
        <Navigate
          to="/meetings/$meetingId"
          params={{ meetingId: String(parent) }}
          search={{ note: noteId, pin, photo }}
          replace
        />
      );
  }
  return <UnfiledNote />;
}

function UnfiledNote() {
  const { noteId } = Route.useParams();
  const { pin, photo } = Route.useSearch();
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
      home={() => void navigate({ to: "/" })}
    />
  );
}
