import { AppShell } from "@app/features/app-shell";
import { LiveRecordings, RemoveLineDialog, useRecordings } from "@app/features/captions/client";
import { PocTester, PocViewer } from "@app/features/pocs/client";
import { AccountChip, AccountDialog, useAccounts } from "@app/features/settings/client";
import { LibrarySearch, useLibrary } from "@app/features/sketchbook/client";
import { CaptureDialog, noteResults, useNotes } from "@app/features/visual-notes/client";
import { UpdateBanner } from "@app/features/updates/client";
import { Toaster } from "@app/ui/components/toast";
import {
  createFileRoute,
  Link,
  Outlet,
  useMatch,
  useMatchRoute,
  useNavigate,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import {
  AudioLinesIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  MicIcon,
} from "@app/ui/components/icons";

// The sidebar writes this cookie when it is toggled, so the server can render it the way the user left it.
const getSidebarOpen = createServerFn({ method: "GET" }).handler(
  () => getCookie("sidebar_state") !== "false",
);

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => ({ sidebarOpen: await getSidebarOpen() }),
  component: AppLayout,
});

const openMeeting = (id: number) => (
  <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
);

export const openNote = (
  noteId: string,
  pin?: string,
  photo?: string,
  parent?: { occurrenceId: number },
) => <Link to="/notes/$noteId" params={{ noteId }} search={{ pin, photo, ...parent }} />;

/** Everything around the pages, and what has to work on all of them. */
function AppLayout() {
  const notes = useNotes();
  const accounts = useAccounts();
  const navigate = useNavigate();
  const { sidebarOpen } = Route.useRouteContext();
  const matches = useMatchRoute();
  const inWorkspace = useMatch({
    from: "/_app/_workspace",
    shouldThrow: false,
    select: () => true,
  });
  const recordings = useRecordings();
  const library = useLibrary();
  const recording = recordings.data?.map((item) => item.session.occurrenceId) ?? [];

  return (
    <AppShell
      home={<Link to="/" />}
      defaultOpen={sidebarOpen}
      navItems={[
        {
          label: "Workspace",
          icon: LayoutDashboardIcon,
          link: <Link to="/" activeOptions={{ exact: true }} />,
          active: inWorkspace,
        },
        { label: "Record a meeting", icon: AudioLinesIcon, link: <Link to="/record" /> },
      ]}
      search={
        <LibrarySearch
          openMeeting={openMeeting}
          visual={(query) => noteResults(notes.data ?? [], query, openNote)}
        />
      }
      recent={(library.data ?? [])
        .filter(({ occurrence }) => occurrence.endedAt !== null)
        .slice(0, 6)
        .map(({ occurrence }) => ({
          label: occurrence.title,
          detail: new Date(occurrence.startedAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
          icon: occurrence.kind === "thought" ? MicIcon : FileTextIcon,
          link: (
            <Link
              key={occurrence.id}
              to="/meetings/$meetingId"
              params={{ meetingId: String(occurrence.id) }}
            />
          ),
        }))}
      live={<LiveRecordings link={openMeeting} />}
      account={<AccountChip />}
      wide={
        matches({ to: "/meetings/$meetingId" }) !== false ||
        matches({ to: "/sample" }) !== false ||
        matches({ to: "/notes/$noteId" }) !== false
      }
    >
      <Outlet />
      <CaptureDialog
        account={accounts.data?.current}
        notes={notes.data ?? []}
        sessions={library.data ?? []}
        open={(noteId, parent) =>
          void navigate({ to: "/notes/$noteId", params: { noteId }, search: parent })
        }
      />
      <PocTester />
      <PocViewer recording={recording} />
      <RemoveLineDialog />
      <AccountDialog />
      <UpdateBanner hold={recording.length > 0} />
      <Toaster />
    </AppShell>
  );
}
