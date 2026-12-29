import type {
  ActiveRecording,
  CalendarMeeting,
  Meeting,
  WorkIqAction,
  WorkIqStatus,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import {
  AudioLinesIcon,
  CalendarDaysIcon,
  CircleUserRoundIcon,
  Clock3Icon,
  KeyboardIcon,
  LoaderCircleIcon,
  MeetingIcon,
  RefreshCwIcon,
} from "@app/ui/components/icons";
import { Input } from "@app/ui/components/input";
import { useEntrance } from "@app/ui/components/motion";
import { Panel, PanelBody, PanelFooter, PanelTitle } from "@app/ui/components/panel";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { AppHeader } from "@app/features/app-header";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";
import { clockTime, friendlyDay } from "@app/features/shared/client/format";
import { LinkButton } from "@app/features/shared/client/link-button";
import { RECORDINGS_KEY, useRecordings } from "@app/features/captions/client/use-transcript";

const endpoint = "/api/captions/discover";
const setupKey = ["captions", "discover"];
const picker = createStore({ calendar: true });
const calendarLabels = {
  current: "Scheduled now",
  recent: "Recent meetings",
  upcoming: "Upcoming",
};
const setup = <T,>(input: WorkIqAction) => request<T>(endpoint, jsonRequest("POST", input));
const edits = createStore<{ tenant?: string; clientId?: string }>({
  tenant: undefined,
  clientId: undefined,
});

function AccountSetup({ status }: { status: WorkIqStatus }) {
  const client = useQueryClient();
  const tenant = edits.useStore((s) => s.tenant) ?? status.tenant;
  const clientId = edits.useStore((s) => s.clientId) ?? status.clientId;
  const auth = useMutation({
    mutationFn: (action: WorkIqAction) => setup<{ code?: string }>(action),
    onSuccess: () => client.invalidateQueries({ queryKey: setupKey }),
    gcTime: 0,
  });
  const connectingCli = auth.isPending && auth.variables.action === "cli";
  return (
    <Panel>
      <PanelBody className="grid-cols-[minmax(0,1fr)] gap-3 p-4 sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-y-2">
          <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-well max-[380px]:hidden">
              <CircleUserRoundIcon aria-hidden="true" className="size-6 text-graphite" />
            </span>
            <div className="grid min-w-0 gap-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <PanelTitle>Microsoft Work IQ</PanelTitle>
                {status.account && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/10 px-2 py-0.5 text-xs font-medium text-ok">
                    <span className="size-1.5 rounded-full bg-current" />
                    Connected
                  </span>
                )}
              </div>
              <p className="text-[13px] text-muted-foreground wrap-anywhere">
                {status.account ?? "Use the default Work IQ account on this computer."}
              </p>
            </div>
          </div>
          {status.account && (
            <>
              <div className="col-start-1 row-start-2 flex items-center gap-2 text-xs text-muted-foreground sm:ms-14">
                <AudioLinesIcon aria-hidden="true" className="size-4 shrink-0" />
                {status.mode === "cli" ? "Local CLI" : "Microsoft sign-in · Live stream"}
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="col-start-2 row-start-2 text-muted-foreground hover:text-foreground sm:row-span-2 sm:row-start-1"
                disabled={auth.isPending}
                onClick={() => auth.mutate({ action: "disconnect" })}
              >
                Disconnect
              </Button>
            </>
          )}
        </div>
        {!status.account &&
          (status.pending && !connectingCli ? (
            <>
              <p role="status">
                {auth.data?.code ? (
                  <>
                    Open{" "}
                    <a
                      className="underline"
                      href="https://microsoft.com/devicelogin"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Microsoft device sign-in
                    </a>{" "}
                    and enter <strong data-agent-secret="">{auth.data.code}</strong>.
                  </>
                ) : (
                  "Waiting for Microsoft sign-in…"
                )}
              </p>
              <Button
                className="w-fit"
                variant="outline"
                disabled={auth.isPending}
                onClick={() => auth.mutate({ action: "disconnect" })}
              >
                Cancel sign-in
              </Button>
            </>
          ) : (
            <>
              <Button
                className="w-fit"
                disabled={auth.isPending}
                aria-busy={connectingCli}
                onClick={() => auth.mutate({ action: "cli" })}
              >
                {connectingCli && (
                  <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />
                )}
                {connectingCli ? "Connecting to Work IQ…" : "Use Work IQ CLI"}
              </Button>
              <Collapsible defaultOpen={!!status.clientId}>
                <CollapsibleTrigger>Advanced · Microsoft sign-in</CollapsibleTrigger>
                <CollapsiblePanel>
                  <form
                    className="grid gap-3 pt-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      auth.mutate({
                        action: "direct",
                        clientId: clientId.trim(),
                        tenant: tenant.trim(),
                      });
                    }}
                  >
                    <p className="text-muted-foreground">
                      For direct streaming, use the Entra registration your organization approved
                      for Boardroom Sketch. Do not enter a client secret.
                    </p>
                    <label className="grid gap-1.5">
                      Application (client) ID
                      <Input
                        name="clientId"
                        required
                        value={clientId}
                        onChange={(e) => edits.set({ clientId: e.target.value })}
                      />
                    </label>
                    <label className="grid gap-1.5">
                      Tenant ID or domain
                      <Input
                        required
                        value={tenant}
                        onChange={(e) => edits.set({ tenant: e.target.value })}
                      />
                    </label>
                    <Button
                      type="submit"
                      variant="outline"
                      className="w-fit"
                      disabled={auth.isPending}
                    >
                      Connect Microsoft account
                    </Button>
                  </form>
                </CollapsiblePanel>
              </Collapsible>
            </>
          ))}
        {auth.isPending && (
          <p role="status" className={connectingCli ? "sr-only" : undefined}>
            Checking account…
          </p>
        )}
        {(auth.error || status.problem) && (
          <p role="alert" className="text-destructive">
            {auth.error?.message ?? status.problem}
          </p>
        )}
      </PanelBody>
    </Panel>
  );
}

type RecordProps = {
  onStarted: (occurrenceId: number) => void;
  openLink: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  secondary?: ReactNode;
  emptyId?: number;
};

function MeetingPicker({
  emptyId,
  onStarted,
  openLink,
  account,
}: RecordProps & { account: string }) {
  const client = useQueryClient();
  const showCalendar = picker.useStore((state) => state.calendar);
  const recordings = useRecordings();
  const calendar = useQuery({
    queryKey: ["workiq", "calendar", account],
    queryFn: ({ signal }) =>
      request<CalendarMeeting[]>(endpoint, {
        ...jsonRequest("POST", { action: "calendar" }),
        signal,
      }),
    enabled: showCalendar,
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
  });
  const start = useMutation({
    mutationFn: async (input: CalendarMeeting | HTMLFormElement) => {
      let meetingId: string;
      if ("startsAt" in input) meetingId = input.id;
      else {
        const data = new FormData(input);
        const meeting = await setup<Meeting>({
          action: "manual",
          meetingId: String(data.get("meeting")),
          passcode: String(data.get("passcode")),
        });
        meetingId = meeting.id;
      }
      return request<ActiveRecording>(
        "/api/captions/recordings",
        jsonRequest("POST", { meetingId, emptyId }),
      );
    },
    onSuccess: (recording) => {
      client.setQueryData<ActiveRecording[]>(RECORDINGS_KEY, (active = []) => [
        ...active.filter((item) => item.meetingId !== recording.meetingId),
        recording,
      ]);
      void client.invalidateQueries({ queryKey: RECORDINGS_KEY });
      void client.invalidateQueries({ queryKey: ["library"] });
      void client.invalidateQueries({ queryKey: ["meetings"] });
      onStarted(recording.session.occurrenceId);
    },
    gcTime: 0,
  });
  return (
    <Panel>
      <PanelBody className="grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-6">
        <div className="grid gap-2">
          <PanelTitle className="font-serif text-2xl">Choose a meeting</PanelTitle>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Join your scheduled meeting with this account and notify everyone. In Teams, choose{" "}
            <strong className="font-medium text-foreground">
              More → Record and transcribe → Start transcription
            </strong>
            . Live captions alone aren’t enough.
          </p>
        </div>
        {recordings.data
          ?.filter((r) => r.kind === "meeting")
          .map((r) => (
            <LinkButton key={r.meetingId} link={openLink(r.session.occurrenceId)}>
              Open {r.title}
            </LinkButton>
          ))}
        <SegmentedControl
          aria-label="Find a meeting"
          value={showCalendar ? "calendar" : "manual"}
          disabled={start.isPending}
          onValueChange={(value) => {
            if (!value) return;
            picker.set({ calendar: value === "calendar" });
            start.reset();
          }}
        >
          <SegmentedControlItem value="calendar" className="flex-1 max-sm:px-2">
            <CalendarDaysIcon aria-hidden="true" className="size-4" /> Calendar
          </SegmentedControlItem>
          <SegmentedControlItem value="manual" className="flex-1 max-sm:px-2">
            <KeyboardIcon aria-hidden="true" className="size-4" /> Link or ID
          </SegmentedControlItem>
        </SegmentedControl>
        {showCalendar && (
          <div className="grid min-w-0 gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="section-label" role="status">
                {calendar.isPending ? "Loading your calendar…" : "Times shown in your local time"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={calendar.isFetching || start.isPending}
                onClick={() => void calendar.refetch()}
              >
                <RefreshCwIcon
                  className={calendar.isFetching ? "motion-safe:animate-spin" : undefined}
                />
                {calendar.isRefetching ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
            {calendar.error && (
              <p role="alert" className="text-destructive">
                {calendar.error.message}
              </p>
            )}
            {!calendar.error && calendar.data?.length === 0 && (
              <p role="status" className="rounded-control bg-well p-4 text-muted-foreground">
                No supported meetings found. Switch to Link or ID to enter the meeting details.
              </p>
            )}
            {[...Map.groupBy(calendar.data ?? [], (meeting) => meeting.period)].map(
              ([period, meetings]) => (
                <section
                  key={period}
                  className="grid min-w-0 gap-2"
                  aria-label={calendarLabels[period]}
                >
                  <h3 className="text-sm font-semibold">{calendarLabels[period]}</h3>
                  {period === "recent" && (
                    <p className="text-xs text-muted-foreground">
                      Capture only works if the meeting is still live.
                    </p>
                  )}
                  {meetings.map((meeting) => (
                    <div
                      className="flex flex-wrap items-center gap-3 rounded-control bg-well p-3"
                      key={`${meeting.id}:${meeting.startsAt}`}
                    >
                      <MeetingIcon aria-hidden="true" className="size-4 text-graphite" />
                      <div className="grid min-w-0 flex-1 basis-36 gap-1 wrap-anywhere">
                        <span className="font-medium">{meeting.title}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {friendlyDay(meeting.startsAt)} · {clockTime(meeting.startsAt)} –{" "}
                          {clockTime(meeting.endsAt)}
                          {meeting.organizer && ` · ${meeting.organizer}`}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        className="min-w-34 aria-busy:opacity-100"
                        aria-label={`Start capture for ${meeting.title}`}
                        aria-busy={start.isPending && start.variables === meeting}
                        disabled={
                          start.isPending ||
                          recordings.data?.some((r) => r.meetingId === meeting.id)
                        }
                        onClick={() => start.mutate(meeting)}
                      >
                        {start.isPending && start.variables === meeting ? (
                          <>
                            <LoaderCircleIcon
                              aria-hidden="true"
                              className="motion-safe:animate-spin"
                            />
                            <span>Connecting…</span>
                          </>
                        ) : (
                          "Start capture"
                        )}
                      </Button>
                      {start.error && start.variables === meeting && (
                        <p role="alert" className="basis-full text-[13px] text-destructive">
                          {start.error.message}
                        </p>
                      )}
                    </div>
                  ))}
                </section>
              ),
            )}
          </div>
        )}
        <form
          className={showCalendar ? "hidden" : "grid min-w-0 gap-4"}
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate(e.currentTarget);
          }}
        >
          <label className="grid min-w-0 gap-2 text-[13px] font-medium">
            Meeting ID or Teams join link
            <Input
              className="h-10 font-normal"
              name="meeting"
              placeholder="Paste a Teams link or enter the meeting ID"
              required
              data-agent-secret=""
            />
          </label>
          <label className="grid min-w-0 gap-2 text-[13px] font-medium">
            Passcode
            <Input
              className="h-10 font-normal"
              type="password"
              name="passcode"
              placeholder="Leave blank if included in the link"
              data-agent-secret=""
            />
          </label>
          <Button size="lg" className="mt-1 w-full" type="submit" disabled={start.isPending}>
            {start.isPending ? (
              <LoaderCircleIcon className="motion-safe:animate-spin" />
            ) : (
              <AudioLinesIcon />
            )}
            Start capture
          </Button>
        </form>
        {start.isPending && (
          <p role="status" className={showCalendar ? "sr-only" : undefined}>
            Connecting to the transcript…
          </p>
        )}
        {!showCalendar && start.error && (
          <p role="alert" className="text-destructive">
            {start.error.message}
          </p>
        )}
      </PanelBody>
      <PanelFooter className="flex-nowrap items-start gap-2 text-xs leading-5 text-muted-foreground">
        <Clock3Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>Words can arrive 15–60 seconds late or longer. Stop capture when you leave.</span>
      </PanelFooter>
    </Panel>
  );
}

export function RecordPage(props: RecordProps) {
  const enter = useEntrance("page");
  const status = useQuery({
    queryKey: setupKey,
    queryFn: () => request<WorkIqStatus>(endpoint),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.pending ? 2000 : false),
  });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="Record a meeting" />
      <ScrollArea className="flex-1 bg-background" aria-label="Recording setup">
        <div ref={enter} className="mx-auto grid max-w-2xl gap-4 px-4 pt-3 pb-12 sm:pt-[3vh]">
          {props.emptyId && (
            <p className="text-sm text-muted-foreground">
              The recording will be added to your empty workspace item.
            </p>
          )}
          {status.isPending && <p role="status">Checking Work IQ setup…</p>}
          {status.error && (
            <p role="alert" className="text-destructive">
              {status.error.message}
            </p>
          )}
          {status.data && <AccountSetup status={status.data} />}
          {status.data?.account && (
            <MeetingPicker key={status.data.account} account={status.data.account} {...props} />
          )}
          {props.secondary && <div className="px-3 text-center">{props.secondary}</div>}
        </div>
      </ScrollArea>
    </div>
  );
}
