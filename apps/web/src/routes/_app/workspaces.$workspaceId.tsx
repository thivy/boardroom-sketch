import { PagePicker, SessionLibrary } from "@app/features/sketchbook/client";
import { FolderPage } from "@app/features/workspaces/client";
import { AddNote, NoteLibrary, RecoverNotes, useNotes } from "@app/features/visual-notes/client";
import { openNote } from "../_app";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";

export const Route = createFileRoute("/_app/workspaces/$workspaceId")({
  component: FolderRoute,
});

function FolderRoute() {
  const { workspaceId } = Route.useParams();
  const folderId = Number(workspaceId);
  const navigate = useNavigate();
  const notes = useNotes();
  const items = notes.data?.filter((n) => n.folderIds.includes(folderId)) ?? [];
  return (
    <FolderPage
      key={workspaceId}
      id={folderId}
      addVisual={
        <>
          <AddNote folderId={folderId} />
          <RecoverNotes notes={notes.data ?? []} parent={{ folderId }} />
        </>
      }
      hasVisuals={items.length > 0 || notes.isError}
      backLink={
        <Link
          to="/"
          className="flex items-center gap-1 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronLeftIcon className="size-4" /> Workspace
        </Link>
      }
      onDeleted={() => navigate({ to: "/", replace: true })}
      meetings={(folder) => (
        <SessionLibrary
          visualError={notes.error?.message}
          visuals={{
            count: items.length,
            render: (list, filtering) => (
              <NoteLibrary
                heading="Visual notes"
                notes={items}
                open={(id) => openNote(id, undefined, undefined, { folderId })}
                list={list}
                filtering={filtering}
              />
            ),
          }}
          folder={folder}
          openMeeting={(id) => (
            <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
          )}
        />
      )}
      picker={({ ids, onAdd }) => <PagePicker ids={ids} onAdd={onAdd} />}
    />
  );
}
