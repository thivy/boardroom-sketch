import type { ActiveRecording, Meeting } from "@app/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@app/ui/components/alert-dialog";
import { Button } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { Panel, PanelTitle } from "@app/ui/components/panel";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import { cn } from "@app/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, LoaderCircleIcon, MeetingIcon } from "@app/ui/components/icons";
import type { ReactElement, ReactNode } from "react";
import { AppHeader } from "@app/features/app-header";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";
import { friendlyDay, plural } from "@app/features/shared/client/format";
import { LinkButton } from "@app/features/shared/client/link-button";
import { RecordingMark } from "@app/features/captions/client/recording-bar";
import { RECORDINGS_KEY } from "@app/features/captions/client/use-transcript";

type FoundMeeting = Meeting & { recorded: number; lastRecordedAt: number | null };
type Discovery = {
  connected: boolean;
  canPrepare: boolean;
  meetings: FoundMeeting[];
  recordings: ActiveRecording[];
  problem?: string;
};

const LOOK_EVERY_MS = 2_500;

const page = createStore({
  /** The warning that restarting Teams leaves the meeting. */
  warning: false,
  /** Teams was restarted from here, so the person has to go back into their meeting. */
  restarted: false,
  /** The meeting that was here a moment ago. */
  gone: undefined as string | undefined,
});
let lastSeen: FoundMeeting[] = [];

function noticeEnded(meetings: FoundMeeting[]) {
  const missing = lastSeen.find((before) => !meetings.some((item) => item.id === before.id));
  if (missing && meetings.length === 0) page.set({ gone: missing.title });
  else if (meetings.length > 0) page.set({ gone: undefined });
  lastSeen = meetings;
}

/** A mark that inks itself in once its step is done. The step that needs attention is the only one that asks. */
function Step({
  done,
  current,
  title,
  children,
}: {
  done: boolean;
  current: boolean;
  title: string;
  children?: ReactNode;
}) {
  return (
    <Panel
      render={<li />}
      variant={current ? "raised" : "shelf"}
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 p-5 sm:p-6"
    >
      <span
        aria-hidden="true"
        className={cn(
          "mt-2 grid size-7 place-items-center rounded-full bg-well",
          current && "ring-2 ring-highlight",
          done && "bg-primary text-primary-foreground",
        )}
      >
        {done ? (
          <CheckIcon className="size-4 animate-check" />
        ) : (
          <span className={cn("size-2 rounded-full bg-graphite", current && "bg-highlight")} />
        )}
      </span>
      <div className="grid content-center gap-3 py-2">
        <PanelTitle
          key={String(done)}
          className={cn("text-lg", !done && !current && "text-muted-foreground")}
        >
          {title}
          <span className="sr-only">{done ? " (done)" : current ? " (next)" : ""}</span>
        </PanelTitle>
        {current && children}
      </div>
    </Panel>
  );
}

function RestartWarning({ onRestart }: { onRestart: () => void }) {
  const open = page.useStore((state) => state.warning);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && page.set({ warning: false })}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Restart Teams now?</AlertDialogTitle>
          <AlertDialogDescription>
            Teams has to close and open again before its captions can be read. If you are in a
            meeting, you will leave it and need to rejoin. It takes up to a minute.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Not now</AlertDialogCancel>
          <AlertDialogAction
            data-agent-confirm="Closes Microsoft Teams, leaving any meeting, and opens it again."
            action={() => {
              page.set({ warning: false });
              onRestart();
            }}
          >
            Restart now
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** For a Mac, or anyone who would rather not restart Teams: a browser that lets its captions be read. */
const BrowserRoute = ({ open }: { open: boolean }) => (
  <Collapsible
    key={String(open)}
    defaultOpen={open}
    className="max-w-xl text-[13px] text-muted-foreground"
  >
    <CollapsibleTrigger className="font-medium text-foreground">
      Use Teams in a browser instead
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <ol className="mt-2 grid list-decimal gap-1.5 pl-5">
        <li>Close Chrome or Edge completely.</li>
        <li>
          Start it from a terminal with{" "}
          <code className="rounded bg-secondary px-1.5 py-0.5">
            --remote-debugging-port=9222 --user-data-dir=/tmp/boardroom
          </code>
        </li>
        <li>Open teams.microsoft.com there and join your meeting. It appears here by itself.</li>
      </ol>
    </CollapsiblePanel>
  </Collapsible>
);

export function RecordPage({
  emptyId,
  onStarted,
  openLink,
  secondary,
}: {
  /** The recording is running: go to its page. */
  onStarted: (occurrenceId: number) => void;
  openLink: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  /** Other ways to begin, from other features. */
  secondary?: ReactNode;
  emptyId?: number;
}) {
  const queryClient = useQueryClient();
  const restarted = page.useStore((state) => state.restarted);
  const gone = page.useStore((state) => state.gone);
  const enter = useEntrance("page");
  const title = useEntrance("detail");

  const discovery = useQuery({
    queryKey: ["captions", "discover"],
    queryFn: async () => {
      const found = await request<Discovery>("/api/captions/discover");
      noticeEnded(found.meetings);
      return found;
    },
    // It keeps looking, so nobody has to press anything to find a meeting.
    refetchInterval: LOOK_EVERY_MS,
    staleTime: 0,
    gcTime: 0,
  });
  const restart = useMutation({
    mutationFn: () => request("/api/captions/prepare", jsonRequest("POST", {})),
    onSuccess: () => {
      page.set({ restarted: true });
      return discovery.refetch();
    },
  });
  const start = useMutation({
    mutationFn: (meetingId: string) =>
      request<ActiveRecording>(
        "/api/captions/recordings",
        jsonRequest("POST", { meetingId, emptyId }),
      ),
    onSuccess: async (recording) => {
      await queryClient.invalidateQueries({ queryKey: RECORDINGS_KEY });
      if (emptyId) {
        void queryClient.invalidateQueries({ queryKey: ["library"] });
        void queryClient.invalidateQueries({ queryKey: ["meetings"] });
      }
      onStarted(recording.session.occurrenceId);
    },
  });

  const view = discovery.data;
  const connected = view?.connected ?? false;
  const running = new Map(view?.recordings.map((item) => [item.meetingId, item]));
  const meetings = view?.meetings ?? [];
  const [likely] = meetings.filter((meeting) => !running.has(meeting.id));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="Record a meeting" />
      <ScrollArea className="flex-1 bg-background" aria-label="Recording setup">
        <div ref={enter} className="mx-auto grid max-w-2xl gap-6 px-4 pt-6 pb-16 sm:pt-[5vh]">
          {emptyId && (
            <p className="text-sm text-muted-foreground">
              The recording will be added to your empty workspace item.
            </p>
          )}
          <div className="grid gap-3">
            <div className="flex flex-col gap-2 px-1 pb-3">
              <p className="text-xs font-medium text-muted-foreground">Microsoft Teams</p>
              <p
                key={likely?.id}
                ref={title}
                className="font-serif text-2xl font-semibold tracking-tight wrap-anywhere"
              >
                {likely?.title ?? "Set up recording"}
              </p>
            </div>
            <ol className="grid gap-2">
              <Step
                done={connected}
                current={!connected && view !== undefined}
                title={connected ? "Teams connected" : "Connect to Teams"}
              >
                {restart.isPending ? (
                  <p role="status" className="flex items-center gap-2 text-sm">
                    <LoaderCircleIcon className="size-4 animate-spin" />
                    Restarting Teams. This can take up to a minute.
                  </p>
                ) : (
                  <>
                    <p className="max-w-md text-sm text-muted-foreground">
                      {view?.canPrepare
                        ? "Teams needs to restart so its captions can be read. If you are in a meeting right now, you will need to rejoin it."
                        : "Teams can only be restarted from here on Windows. Open it in a browser instead."}
                    </p>
                    {view?.canPrepare && (
                      <Button
                        size="lg"
                        className="w-fit"
                        onClick={() => page.set({ warning: true })}
                      >
                        Restart Teams
                      </Button>
                    )}
                    {restart.isError && (
                      <p role="alert" className="max-w-md text-sm text-red-pencil">
                        {restart.error.message} Quit Teams yourself and try again, or use a browser.
                      </p>
                    )}
                    <BrowserRoute open={view?.canPrepare === false} />
                  </>
                )}
              </Step>

              <Step
                done={connected && meetings.length > 0}
                current={connected}
                title={
                  meetings.length > 1
                    ? `${meetings.length} meetings found`
                    : meetings.length === 1
                      ? "Meeting found"
                      : "Join your meeting"
                }
              >
                {meetings.length === 0 ? (
                  <p role="status" className="max-w-md text-sm text-muted-foreground">
                    {gone && <>“{gone}” has ended. </>}
                    {restarted
                      ? "Teams is back. Rejoin your meeting and it will appear here."
                      : "Join your meeting and it will appear here."}
                  </p>
                ) : (
                  <ul className="grid gap-2.5">
                    {meetings.map((meeting) => {
                      const active = running.get(meeting.id);
                      return (
                        <li
                          key={meeting.id}
                          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-well py-3 pr-3 pl-4"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{meeting.title}</span>
                            <span className="block text-[13px] text-muted-foreground">
                              {meeting.recorded > 0 && meeting.lastRecordedAt
                                ? `You've recorded this ${plural(meeting.recorded, "time")}, last ${friendlyDay(meeting.lastRecordedAt).toLowerCase()}`
                                : "New to your workspace"}
                            </span>
                          </span>
                          {active && emptyId ? (
                            <span className="text-sm text-muted-foreground">Already recording</span>
                          ) : active ? (
                            <LinkButton link={openLink(active.session.occurrenceId)}>
                              <RecordingMark state={active.state} /> Open
                            </LinkButton>
                          ) : (
                            <Button
                              size="lg"
                              variant={meeting.id === likely?.id ? "default" : "outline"}
                              disabled={start.isPending}
                              onClick={() => start.mutate(meeting.id)}
                            >
                              {start.isPending && start.variables === meeting.id ? (
                                <LoaderCircleIcon className="animate-spin" />
                              ) : (
                                <MeetingIcon />
                              )}
                              Start recording
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {start.isError && (
                  <p role="alert" className="text-sm text-red-pencil">
                    {start.error.message}
                  </p>
                )}
                {meetings.length > 0 && (
                  <p className="max-w-lg text-[13px] text-muted-foreground">
                    Tell the others they are being recorded, and turn on live captions in Teams.
                    Only what is said after you start is kept.
                  </p>
                )}
              </Step>
            </ol>
          </div>
          {secondary && <div className="px-3 text-center">{secondary}</div>}
        </div>
      </ScrollArea>
      <RestartWarning onRestart={() => restart.mutate()} />
    </div>
  );
}
