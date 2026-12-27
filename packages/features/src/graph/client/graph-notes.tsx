import {
  AGENT_ROLES,
  type ModelUse,
  type ActiveRecording,
  type GraphBuildStatus,
  type OccurrenceCaption,
} from "@app/contracts";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@app/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { Progress } from "@app/ui/components/progress";
import { cn } from "@app/ui/lib/utils";
import { HistoryIcon, LoaderCircleIcon, PencilLineIcon } from "@app/ui/components/icons";
import type { ReactNode } from "react";
import { ApiError, request } from "../../shared/client/api-request";
import { askForAccount } from "../../shared/client/account-need";
import { useNow } from "../../shared/client/clock-store";
import { createStore } from "../../shared/client/create-store";
import { clockTime, friendlyDay, plural } from "../../shared/client/format";
import { looksEnglish } from "./language";
import { useBuild, useLiveChoice, useSetLive, type GraphView } from "./use-graph";

/** "Not now" is kept for as long as the app is open, so nothing nags. */
const asked = createStore(
  { declined: false, languageSeen: false, wholeOffered: false },
  { onUnused: () => {} },
);

const SECONDS_A_CALL = 13;

const about = (calls: number) => {
  const seconds = Math.max(1, calls) * SECONDS_A_CALL;
  return seconds < 75 ? "about a minute" : `about ${Math.round(seconds / 60)} minutes`;
};

const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cn(
      "grid max-w-[min(100%,32rem)] animate-rise gap-3 rounded-panel border bg-popover p-5 text-sm",
      className,
    )}
  >
    {children}
  </div>
);

const Note = ({ tone, children }: { tone?: string; children: ReactNode }) => (
  <p
    role="status"
    className={cn(
      "flex min-w-0 animate-rise flex-wrap items-center gap-2 rounded-control border bg-popover px-4 py-2 text-[13px] wrap-anywhere",
      tone,
    )}
  >
    {children}
  </p>
);

/** The one question before anything said in a meeting is sent to a model by itself. */
function LiveQuestion({ account }: { account: string | undefined }) {
  const setLive = useSetLive();
  const turnOn = () =>
    setLive.mutate(
      { enabled: true, consent: true },
      {
        onError: (error) => {
          if (error instanceof ApiError && error.code === "account") askForAccount(turnOn);
        },
      },
    );
  return (
    <Card>
      <p className="font-ink text-xl leading-tight font-medium text-ink">
        Understand this meeting while it happens?
      </p>
      <p className="text-muted-foreground">
        What people say is then sent to GitHub Copilot as they say it
        {account ? (
          <>
            , as <b className="font-semibold text-foreground">{account}</b>. It uses that
            account&apos;s Copilot allowance.
          </>
        ) : (
          ". You choose the GitHub account next, and it uses that account's Copilot allowance."
        )}{" "}
        You are asked this once, and the recording works either way.
      </p>
      {setLive.isError &&
        !(setLive.error instanceof ApiError && setLive.error.code === "account") && (
          <p role="alert" className="text-red-pencil">
            {setLive.error.message}
          </p>
        )}
      <div className="flex gap-2">
        <Button disabled={setLive.isPending} onClick={turnOn}>
          {setLive.isPending && <LoaderCircleIcon className="animate-spin" />}
          Turn on
        </Button>
        <Button variant="ghost" onClick={() => asked.set({ declined: true })}>
          Not now
        </Button>
      </div>
    </Card>
  );
}

const STEPS: Record<NonNullable<GraphBuildStatus["step"]>, string> = {
  reading: "Reading what was said",
  linking: "Working out what answers what",
  reviewing: "Looking at the whole meeting",
};

function Building({ build, onCancel }: { build: GraphBuildStatus; onCancel: () => void }) {
  const now = useNow();
  const done = build.turns > 0 ? build.processed / build.turns : 0;
  const share = build.step === "reading" ? done * 0.8 : build.step === "linking" ? 0.85 : 0.93;
  const spent = build.startedAt ? Math.floor((now - build.startedAt) / 1000) : 0;
  return (
    <Card className="w-96">
      <p role="status" className="flex items-center gap-2.5">
        <PencilLineIcon className="size-4 animate-pulse-soft text-ink" />
        <span className="text-base font-medium">
          {build.step ? STEPS[build.step] : "Getting ready"}
        </span>
      </p>
      <Progress aria-label="Building the drawing" value={Math.round(share * 100)} />
      <p className="flex items-center justify-between text-[13px] text-muted-foreground">
        <span>
          {plural(build.nodes, "thing")} so far, {spent} s
        </span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Stop
        </Button>
      </p>
      {build.failedBatches > 0 && (
        <p className="text-[13px] text-amber">
          {plural(build.failedBatches, "part")} could not be read and will be missing.
        </p>
      )}
    </Card>
  );
}

/** Everything a person should know about how the drawing is coming along, one thing at a time. */
export function GraphNotes({
  occurrenceId,
  graph,
  recording,
  captions,
  confidential,
  account,
  missedBefore,
}: {
  occurrenceId: number;
  graph: GraphView | undefined;
  recording: ActiveRecording | undefined;
  captions: readonly OccurrenceCaption[];
  confidential: boolean;
  /** The GitHub account in use, once one has been chosen. */
  account: string | undefined;
  /** The live graph was turned on at this moment, so what was said before it has not been read. */
  missedBefore: number | undefined;
}) {
  const declined = asked.useStore((state) => state.declined);
  const languageSeen = asked.useStore((state) => state.languageSeen);
  const wholeOffered = asked.useStore((state) => state.wholeOffered);
  const choice = useLiveChoice();
  const setLive = useSetLive();
  const { start, cancel } = useBuild(occurrenceId);
  if (!graph || !choice.data) return null;
  const { live, build } = graph;
  const items = graph.graph?.nodes.filter(
    (node) => node.type !== "topic" && node.type !== "entity",
  );
  const empty = !items || items.length === 0;

  if (build.state === "running") return <Building build={build} onCancel={() => cancel.mutate()} />;

  if (recording) {
    if (!choice.data.enabled) {
      if (!choice.data.consented && !declined) return <LiveQuestion account={account} />;
      return (
        <Button
          variant="outline"
          className="bg-popover/95"
          disabled={setLive.isPending}
          onClick={() =>
            choice.data.consented
              ? setLive.mutate({ enabled: true })
              : asked.set({ declined: false })
          }
        >
          <PencilLineIcon /> Understand it as we talk
        </Button>
      );
    }
    if (live.state === "limit") {
      return <Note>The live graph has paused. You can finish it after the meeting.</Note>;
    }
    if (live.state === "failing") {
      return (
        <Note tone="text-amber">
          {live.error?.includes("Agent models") ? live.error : "Copilot is not answering."} Your
          transcript is safe. Review after recording.
        </Note>
      );
    }
    if (live.state === "behind") {
      return <Note tone="text-amber">Falling behind. Your transcript is safe.</Note>;
    }
    if (live.since && live.since - recording.session.startedAt > 45_000 && empty) {
      return (
        <Note>
          Understanding from {clockTime(live.since)}. The part before can be read afterwards.
        </Note>
      );
    }
    if (captions.length > 0 && !looksEnglish(captions) && !languageSeen) {
      return (
        <Note>
          Some decisions may stay in pencil: their wording is only recognised in English.
          <button
            type="button"
            className="font-medium underline-offset-4 hover:underline"
            onClick={() => asked.set({ languageSeen: true })}
          >
            Got it
          </button>
        </Note>
      );
    }
    if (empty && live.read.length > 5) return <Note>Nothing to capture yet.</Note>;
    if (empty && captions.length > 0) {
      return <Note>Listening. The first ideas settle in about half a minute.</Note>;
    }
    return null;
  }

  if (live.state === "finishing") {
    return <Note>Still working through the last few minutes.</Note>;
  }

  if (captions.length === 0) return null;
  if (!graph.version || (empty && build.state !== "done")) {
    return (
      <Card>
        <p className="text-lg font-semibold tracking-tight">
          {plural(captions.length, "line")} captured
        </p>
        <p className="text-muted-foreground">
          {confidential
            ? "This meeting is marked confidential, so nothing is built from it unless you ask. "
            : ""}
          Understanding it sends the transcript to GitHub Copilot
          {account && (
            <>
              {" "}
              as <b className="font-semibold text-foreground">{account}</b>
            </>
          )}
          . It takes {about(build.expectedCalls)}.
        </p>
        {(build.error || start.isError) && (
          <p role="alert" className="text-red-pencil">
            {start.error?.message ?? build.error}
          </p>
        )}
        <Button
          size="lg"
          className="w-fit"
          disabled={start.isPending}
          onClick={() =>
            start.mutate(undefined, {
              onError: (error) => {
                if (error instanceof ApiError && error.code === "account") {
                  askForAccount(() => start.mutate());
                }
              },
            })
          }
        >
          {start.isPending ? <LoaderCircleIcon className="animate-spin" /> : <PencilLineIcon />}
          Understand it
        </Button>
      </Card>
    );
  }
  if (build.state === "failed") {
    return (
      <Note tone="text-red-pencil">
        That did not finish, so this is the version from before. {build.error}
      </Note>
    );
  }
  if (missedBefore !== undefined && !wholeOffered) {
    return (
      <Note>
        Understood from {clockTime(missedBefore)}. The part before has not been read.
        <button
          type="button"
          className="font-medium underline-offset-4 hover:underline"
          onClick={() => start.mutate()}
        >
          Read all of it
        </button>
        <button
          type="button"
          className="text-muted-foreground underline-offset-4 hover:underline"
          onClick={() => asked.set({ wholeOffered: true })}
        >
          Not now
        </button>
      </Note>
    );
  }
  if (empty) return <Note>Nothing worth drawing was said, and that is fine.</Note>;
  return null;
}

function ReadingModels({ occurrenceId, version }: { occurrenceId: number; version: number }) {
  const history = useQuery({
    queryKey: ["graph", occurrenceId, "models", version],
    queryFn: () =>
      request<ModelUse[]>(`/api/graph/events?occurrence=${occurrenceId}&version=${version}`),
  });
  return (
    <section className="grid gap-1 text-xs text-muted-foreground wrap-anywhere">
      <h4 className="font-medium text-foreground">How this was made</h4>
      {history.isError ? (
        <p role="alert">{history.error.message}</p>
      ) : history.isPending ? (
        "Checking…"
      ) : !history.data.length ? (
        "Model not recorded"
      ) : (
        history.data.map((use) => (
          <p key={`${use.role}:${use.model}`}>
            {AGENT_ROLES[use.role][0]} · {use.model ?? "Model not recorded"} · {use.source} ·{" "}
            {shortDate(use.at)}
          </p>
        ))
      )}
    </section>
  );
}

const shortDate = (at: number) => new Date(at).toLocaleDateString();

/** Earlier readings of the same meeting, and a way to read it again without losing anybody's changes. */
export function Versions({ occurrenceId, graph }: { occurrenceId: number; graph: GraphView }) {
  const { start, useVersion } = useBuild(occurrenceId);
  const running = graph.build.state === "running";
  if (!graph.version) return null;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" title="How this drawing was read">
            <HistoryIcon /> Version {graph.version.version}
          </Button>
        }
      />
      <PopoverContent align="end" className="grid gap-3">
        <PopoverTitle className="text-[13px] font-semibold">Readings of this meeting</PopoverTitle>
        <ul className="grid gap-1">
          {graph.versions.map((version) => (
            <li
              key={version.id}
              className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 odd:bg-secondary/40"
            >
              <span className="text-[13px]">
                <b className="font-medium">Version {version.version}</b>
                <span className="block text-muted-foreground">
                  {friendlyDay(version.createdAt)}, {clockTime(version.createdAt)} ·{" "}
                  {plural(version.nodes, "thing")}
                </span>
              </span>
              {version.state === "current" ? (
                <span className="text-xs text-muted-foreground">In use</span>
              ) : (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={useVersion.isPending || running}
                  onClick={() => useVersion.mutate(version.id)}
                >
                  Use this one
                </Button>
              )}
            </li>
          ))}
        </ul>
        <ReadingModels occurrenceId={occurrenceId} version={graph.version.id} />
        <Button
          variant="outline"
          size="sm"
          disabled={start.isPending || running}
          onClick={() => start.mutate()}
        >
          Read it again
        </Button>
        <p className="text-xs text-muted-foreground">
          What you changed or inked by hand stays, and this version is kept. It takes{" "}
          {about(graph.build.expectedCalls)}.
        </p>
      </PopoverContent>
    </Popover>
  );
}
