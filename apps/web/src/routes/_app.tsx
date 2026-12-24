import { AppShell } from "@app/features/app-shell";
import { LiveRecordings, RemoveLineDialog, useRecordings } from "@app/features/captions/client";
import { PocTester, PocViewer } from "@app/features/pocs/client";
import { AccountChip, AccountDialog } from "@app/features/settings/client";
import { LibrarySearch, useLibrary } from "@app/features/sketchbook/client";
import { useWorkspaces } from "@app/features/workspaces/client";
import { UpdateBanner } from "@app/features/updates/client";
import { Toaster } from "@app/ui/components/toast";
import { createFileRoute, Link, Outlet, useMatchRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import {
  AudioLinesIcon,
  FileTextIcon,
  FolderIcon,
  LibraryIcon,
  MicIcon,
  FoldersIcon,
  ListChecksIcon,
  ShapesIcon,
} from "lucide-react";

// The sidebar writes this cookie when it is toggled, so the server can render it the way the user left it.
const getSidebarOpen = createServerFn({ method: "GET" }).handler(
  () => getCookie("sidebar_state") !== "false",
);

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => ({ sidebarOpen: await getSidebarOpen() }),
  component: AppLayout,
});

const NAV_ITEMS = [
  {
    label: "Sketchbook",
    icon: LibraryIcon,
    link: <Link to="/" activeOptions={{ exact: true }} />,
  },
  { label: "Record a meeting", icon: AudioLinesIcon, link: <Link to="/record" /> },
  { label: "My actions", icon: ListChecksIcon, link: <Link to="/actions" /> },
  { label: "Prototypes", icon: ShapesIcon, link: <Link to="/ideas" /> },
  { label: "Workspaces", icon: FoldersIcon, link: <Link to="/workspaces" /> },
];

const openMeeting = (id: number) => (
  <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
);

/** Everything around the pages, and what has to work on all of them. */
function AppLayout() {
  const { sidebarOpen } = Route.useRouteContext();
  const matches = useMatchRoute();
  const recordings = useRecordings();
  const library = useLibrary();
  const workspaces = useWorkspaces();
  const recording = recordings.data?.map((item) => item.session.occurrenceId) ?? [];

  return (
    <AppShell
      home={<Link to="/" />}
      defaultOpen={sidebarOpen}
      navItems={NAV_ITEMS}
      search={<LibrarySearch openMeeting={openMeeting} />}
      shortcuts={(workspaces.data ?? []).map(({ id, title }) => ({
        label: title || "Untitled workspace",
        icon: FolderIcon,
        link: <Link key={id} to="/workspaces/$workspaceId" params={{ workspaceId: String(id) }} />,
      }))}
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
        matches({ to: "/meetings/$meetingId" }) !== false || matches({ to: "/sample" }) !== false
      }
    >
      <Outlet />
      <PocTester />
      <PocViewer recording={recording} />
      <RemoveLineDialog />
      <AccountDialog />
      <UpdateBanner hold={recording.length > 0} />
      <Toaster />
    </AppShell>
  );
}
