import { AppShell, Navigation } from "@app/features/app-shell";
import { LiveRecordings, useRecordings } from "@app/features/captions/client";
import { PocTester, PocViewer } from "@app/features/pocs/client";
import { AccountChip, AccountDialog, useAccounts } from "@app/features/settings/client";
import { ErrorBoundary } from "@app/features/shared/client";
import {
  LibrarySearch,
  sessionIcons,
  useLibrary,
  useLibrarySearchOpen,
} from "@app/features/sketchbook/client";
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
import { LayoutDashboardIcon, MeetingIcon } from "@app/ui/components/icons";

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
) =>
  parent ? (
    <Link
      to="/meetings/$meetingId"
      params={{ meetingId: String(parent.occurrenceId) }}
      search={{ note: noteId, pin, photo }}
    />
  ) : (
    <Link to="/notes/$noteId" params={{ noteId }} search={{ pin, photo }} />
  );

function Search() {
  const notes = useNotes(useLibrarySearchOpen());
  return (
    <LibrarySearch
      openMeeting={openMeeting}
      visual={(query) => noteResults(notes.data ?? [], query, openNote)}
    />
  );
}

function Capture() {
  const accounts = useAccounts();
  const navigate = useNavigate();
  return (
    <CaptureDialog
      account={accounts.data?.current}
      open={(noteId, parent) =>
        void navigate({
          to: "/meetings/$meetingId",
          params: { meetingId: String(parent.occurrenceId) },
          search: { note: noteId },
        })
      }
    />
  );
}

function Viewer() {
  const recordings = useRecordings();
  return <PocViewer recording={recordings.data?.map((item) => item.session.occurrenceId) ?? []} />;
}

function Recent() {
  const library = useLibrary();
  return (
    <Navigation
      title="Recent"
      items={(library.data ?? [])
        .filter(({ occurrence }) => occurrence.endedAt !== null)
        .slice(0, 6)
        .map(({ occurrence }) => ({
          label: occurrence.title,
          detail: new Date(occurrence.startedAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
          icon: sessionIcons[occurrence.kind],
          link: (
            <Link
              key={occurrence.id}
              to="/meetings/$meetingId"
              params={{ meetingId: String(occurrence.id) }}
            />
          ),
        }))}
    />
  );
}

/** Everything around the pages, and what has to work on all of them. */
function AppLayout() {
  const { sidebarOpen } = Route.useRouteContext();
  const matches = useMatchRoute();
  const inWorkspace = useMatch({
    from: "/_app/_workspace",
    shouldThrow: false,
    select: () => true,
  });
  const recordings = useRecordings();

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
        { label: "Record a meeting", icon: MeetingIcon, link: <Link to="/record" /> },
      ]}
      search={<Search />}
      recent={<Recent />}
      live={<LiveRecordings link={openMeeting} />}
      account={<AccountChip />}
      wide={
        matches({ to: "/meetings/$meetingId" }) !== false ||
        matches({ to: "/sample" }) !== false ||
        matches({ to: "/notes/$noteId" }) !== false
      }
    >
      <Outlet />
      <ErrorBoundary label="Visual note capture">
        <Capture />
      </ErrorBoundary>
      <ErrorBoundary label="Prototype testing">
        <PocTester />
      </ErrorBoundary>
      <ErrorBoundary label="Prototype viewer">
        <Viewer />
      </ErrorBoundary>
      <ErrorBoundary label="Account selection">
        <AccountDialog />
      </ErrorBoundary>
      <ErrorBoundary label="App updates">
        <UpdateBanner hold={!!recordings.data?.length} />
      </ErrorBoundary>
      <ErrorBoundary label="Notifications">
        <Toaster />
      </ErrorBoundary>
    </AppShell>
  );
}
