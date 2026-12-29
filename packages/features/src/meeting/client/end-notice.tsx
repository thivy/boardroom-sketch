import type { Occurrence, SessionEnd } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { LoaderCircleIcon, MeetingIcon, MicIcon, PlayIcon, XIcon } from "@app/ui/components/icons";
import { useNow } from "@app/features/shared/client/clock-store";
import { createStore } from "@app/features/shared/client/create-store";
import { clockTime, duration } from "@app/features/shared/client/format";
import { RestingLine } from "@app/features/shared/client/sketch/scribble";
import { needsTeams, useMeetingActions } from "@app/features/meeting/client/use-meeting-actions";

/** How it ended matters just after it did; later on it is only one of the meeting's facts. */
const FRESH_MS = 30 * 60_000;

const notice = createStore({ put: undefined as number | undefined });

function words(reason: SessionEnd, at: number, saved: string) {
  switch (reason) {
    case "stopped":
      return { text: `Saved. ${saved} in all.`, resume: "Resume", calm: true };
    case "ended":
      return { text: `The meeting ended. ${saved} saved.`, resume: undefined, calm: true };
    case "lost":
      return {
        text: `Lost connection at ${clockTime(at)}. Everything up to then is saved.`,
        resume: "Reconnect",
        calm: false,
      };
    case "interrupted":
      return {
        text: `This recording was interrupted at ${clockTime(at)}. Everything before that is safe.`,
        resume: "Resume",
        calm: false,
      };
  }
}

/** Whether it was stopped, finished or cut off. They look different, and each says what is safe. */
export function EndNotice({
  occurrence,
  ended,
  lines,
  onMoved,
  onReconnect,
}: {
  occurrence: Occurrence;
  ended: { reason: SessionEnd; at: number } | undefined;
  lines: number;
  onMoved: (occurrenceId: number | undefined) => void;
  onReconnect: () => void;
}) {
  const put = notice.useStore((state) => state.put);
  const { resume, remove } = useMeetingActions(occurrence);
  const now = useNow();
  const last = occurrence.sessions.at(-1);
  if (occurrence.meetingId.startsWith("import:")) return null;
  const at = ended?.at ?? last?.endedAt ?? undefined;
  const reason = ended?.reason ?? last?.endReason ?? undefined;
  const recorded = occurrence.sessions.reduce(
    (sum, session) =>
      sum +
      ((session.endedAt ?? (session === last ? at : undefined) ?? session.startedAt) -
        session.startedAt),
    0,
  );

  if (lines === 0) {
    return (
      <div className="grid flex-1 place-content-center justify-items-center gap-5 p-8 text-center">
        <RestingLine lifted />
        <p className="font-serif text-4xl leading-none tracking-tight">Nothing was captured</p>
        <p className="max-w-md text-sm text-muted-foreground">
          {occurrence.meetingId.startsWith("workiq:")
            ? "Teams did not deliver any transcript lines before capture ended. Check that transcription was running or import the Teams transcript."
            : recorded < 60_000
              ? "It was only recorded for a moment, and nobody spoke."
              : `It listened for ${duration(recorded)} without a single caption. Either nobody spoke, or live captions were never turned on in Teams.`}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="outline"
            disabled={remove.isPending}
            onClick={() => remove.mutate(undefined, { onSuccess: () => onMoved(undefined) })}
          >
            Delete this empty page
          </Button>
          <Button
            disabled={resume.isPending}
            onClick={() => resume.mutate(undefined, { onError: () => onReconnect() })}
          >
            {occurrence.kind === "thought" ? <MicIcon /> : <MeetingIcon />} Record again
          </Button>
        </div>
      </div>
    );
  }

  if (at === undefined || !reason || put === at || now - at > FRESH_MS) return null;
  const { text, resume: again, calm } = words(reason, at, duration(recorded));
  return (
    <div
      role="status"
      className={cn(
        "mx-4 mt-2 flex animate-rise items-center gap-3 rounded-panel px-4 py-3 text-sm",
        calm ? "bg-card" : "bg-amber/10",
      )}
    >
      <span className="mr-auto">
        {text}
        {occurrence.meetingId.startsWith("workiq:") && " Delayed words may be missing."}
        {resume.isError && needsTeams(resume.error) && (
          <span className="block text-[13px] text-muted-foreground">
            Teams is not showing that meeting any more.{" "}
            <button type="button" className="font-medium underline" onClick={onReconnect}>
              Look for it
            </button>
          </span>
        )}
      </span>
      {again && (
        <Button
          size="sm"
          variant={calm ? "outline" : "default"}
          disabled={resume.isPending}
          onClick={() => resume.mutate()}
        >
          {resume.isPending ? (
            <LoaderCircleIcon className="animate-spin" />
          ) : reason === "lost" ? (
            <MeetingIcon />
          ) : (
            <PlayIcon />
          )}
          {again}
        </Button>
      )}
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label="Dismiss"
        onClick={() => notice.set({ put: at })}
      >
        <XIcon />
      </Button>
    </div>
  );
}
