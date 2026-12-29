import {
  EmptyItem,
  LiveRecordings,
  RecordingBar,
  ThoughtComposer,
  TranscriptPane,
  useTranscript,
  WaitingForWords,
} from "@app/features/captions/client";
import { ChatPane } from "@app/features/chat/client";
import {
  AgentIsland,
  FlowView,
  GraphNotes,
  ItemPanel,
  Outcomes,
  StillInPencil,
  understoodFrom,
  useGraph,
  useNudge,
  useSeries,
  Versions,
  WhatMattersMost,
} from "@app/features/graph/client";
import { MeetingScreen } from "@app/features/meeting/client";
import {
  MeetingPocs,
  openPoc,
  PocMark,
  PocOffer,
  PocShelf,
  usePocs,
} from "@app/features/pocs/client";
import { AgentModels, useAccounts, usePreferences } from "@app/features/settings/client";
import {
  ErrorBoundary,
  clearFocus,
  focusNode,
  returnToNotes,
  useMeetingFocus,
} from "@app/features/shared/client";
import { useLibrary } from "@app/features/sketchbook/client";
import { SessionNotes, NotePage, backlinks, useNotes } from "@app/features/visual-notes/client";
import { openNote } from "@app/web/routes/_app";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/meetings/$meetingId")({
  validateSearch: (search): { note?: string; pin?: string; photo?: string } => ({
    note: typeof search.note === "string" ? search.note : undefined,
    pin: typeof search.pin === "string" ? search.pin : undefined,
    photo: typeof search.photo === "string" ? search.photo : undefined,
  }),
  component: MeetingRoute,
});

const openMeeting = (id: number) => (
  <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />
);

function MeetingRoute() {
  const { meetingId } = Route.useParams();
  return <Meeting key={meetingId} id={Number(meetingId)} />;
}

function InlineNote({ id, note }: { id: number; note: string }) {
  const { pin, photo } = Route.useSearch();
  const library = useLibrary("connections");
  const navigate = Route.useNavigate();
  return (
    <NotePage
      key={`${note}:${pin}:${photo}`}
      id={note}
      initialPin={pin}
      initialPhoto={photo}
      pages={library.data ?? []}
      openMeeting={openMeeting}
      openNote={openNote}
      openPoc={openPoc}
      from={id}
      home={() => {
        returnToNotes(id);
        void navigate({ search: {}, replace: true });
      }}
    />
  );
}

/** One meeting's page. The transcript, graph, chat and prototypes are separate features that meet here. */
function Meeting({ id }: { id: number }) {
  const notes = useNotes();
  const { note } = Route.useSearch();
  const openHere = (noteId: string, pin?: string, photo?: string) =>
    openNote(noteId, pin, photo, { occurrenceId: id });
  const navigate = useNavigate();
  const transcript = useTranscript(id);
  const { occurrence, captions, gaps, speakers, recording } = transcript;
  const recorded = recording !== undefined;
  const prototypes = usePocs(id, recorded);
  const graph = useGraph(id, recorded);
  const series = useSeries(id, recorded);
  const accounts = useAccounts();
  const preferences = usePreferences();
  const selected = useMeetingFocus((state) => state.nodeId);
  const thought = occurrence?.kind === "thought";
  const nudge = useNudge(id, captions, thought && recorded);

  const since = understoodFrom(graph.data, occurrence);
  const nodes = graph.data?.graph?.nodes ?? [];
  const node = nodes.find((item) => item.id === selected);

  return (
    <MeetingScreen
      occurrence={occurrence}
      captions={captions}
      recording={recording}
      ended={transcript.ended}
      loading={transcript.loading}
      error={transcript.error}
      inPencil={graph.data?.pencil ?? 0}
      prototypeCount={prototypes.data?.pocs.length ?? 0}
      hasBrief={nodes.some((node) => node.type !== "topic" && node.type !== "entity")}
      summary={recorded ? undefined : graph.data?.version?.summary?.text}
      building={graph.data?.build.state === "running" || graph.data?.live.state === "finishing"}
      series={series.data?.occurrences ?? []}
      recordingBar={recording && <RecordingBar recording={recording} />}
      agentModels={<AgentModels occurrenceId={id} />}
      agentActivity={
        <AgentIsland
          occurrenceId={id}
          graphId={graph.data?.version?.id}
          live={recorded || graph.data?.build.state === "running"}
          collecting={
            recording?.state === "recording" &&
            graph.data?.live.state === "following" &&
            graph.data.live.collecting
          }
        />
      }
      transcript={
        <TranscriptPane
          links={(line) => backlinks(notes.data ?? [], id, openHere, line)}
          captions={captions}
          gaps={gaps}
          speakers={speakers}
          live={recorded}
          solo={speakers.length <= 1}
          understoodFrom={since}
          empty={
            <p className="ps-4 pe-2 pt-3 text-sm text-muted-foreground">
              {recorded
                ? thought
                  ? "Spoken and typed thoughts appear here."
                  : "The words appear here as people speak."
                : occurrence?.kind === "empty"
                  ? "Your transcript will appear here when you start."
                  : "No words were captured."}
            </p>
          }
        />
      }
      composer={
        thought &&
        recording && (
          <ThoughtComposer
            key={recording.session.id}
            recording={recording}
            question={nudge}
            empty={captions.length === 0}
          />
        )
      }
      waiting={
        recording ? (
          <WaitingForWords recording={recording} />
        ) : (
          occurrence?.kind === "empty" && (
            <EmptyItem id={id} record={<Link to="/record" search={{ item: id }} />} />
          )
        )
      }
      drawing={
        <FlowView
          occurrenceId={id}
          captions={captions}
          speakers={speakers}
          graph={graph.data}
          series={series.data}
          live={recorded}
          solo={speakers.length <= 1}
          grows={!recorded}
          signature={preferences.data?.signature}
          openMeeting={openMeeting}
          itemExtra={(item) => <PocMark item={item} occurrenceId={id} recording={recorded} />}
          notes={
            <GraphNotes
              occurrenceId={id}
              graph={graph.data}
              recording={recording}
              captions={captions}
              account={accounts.data?.current?.login}
              missedBefore={since}
            />
          }
        />
      }
      outcomes={
        <>
          <Outcomes
            occurrenceId={id}
            nodes={nodes}
            speakers={speakers}
            onSelect={focusNode}
            beside={
              <ErrorBoundary label="Prototype previews">
                <PocShelf occurrenceId={id} />
              </ErrorBoundary>
            }
          />
          {thought && !recorded && <WhatMattersMost occurrenceId={id} nodes={nodes} />}
        </>
      }
      item={
        node && graph.data?.graph ? (
          <ItemPanel
            key={node.id}
            node={node}
            graph={graph.data.graph}
            quotes={graph.data.quotes}
            occurrenceId={id}
            speakers={speakers}
            onSelect={focusNode}
            onClose={clearFocus}
            extra={<PocOffer node={node} occurrenceId={id} recording={recorded} />}
          />
        ) : null
      }
      leaveNote={
        note
          ? () =>
              void navigate({
                to: "/meetings/$meetingId",
                params: { meetingId: String(id) },
                search: {},
                replace: true,
              })
          : undefined
      }
      visualNotes={
        note ? (
          <InlineNote id={id} note={note} />
        ) : (
          occurrence && (
            <SessionNotes
              notes={notes.data ?? []}
              error={notes.error?.message}
              occurrenceId={id}
              title={occurrence.title}
              open={openHere}
            />
          )
        )
      }
      panels={{
        pencil: ({ wrappingUp, onClose }) => (
          <StillInPencil
            occurrenceId={id}
            nodes={nodes}
            speakers={speakers}
            series={series.data}
            wrappingUp={wrappingUp}
            onSelect={focusNode}
            onClose={onClose}
            openMeeting={openMeeting}
          />
        ),
        ideas: ({ onClose }) => (
          <MeetingPocs key={id} occurrenceId={id} recording={recorded} onClose={onClose} />
        ),
        ask: ({ onClose }) => <ChatPane occurrenceId={id} onClose={onClose} />,
      }}
      versions={graph.data && <Versions occurrenceId={id} graph={graph.data} />}
      alsoLive={<LiveRecordings link={openMeeting} except={id} />}
      openMeeting={openMeeting}
      onMoved={(next) =>
        next === undefined
          ? void navigate({ to: "/" })
          : void navigate({ to: "/meetings/$meetingId", params: { meetingId: String(next) } })
      }
      onReconnect={() => void navigate({ to: "/record" })}
    />
  );
}
