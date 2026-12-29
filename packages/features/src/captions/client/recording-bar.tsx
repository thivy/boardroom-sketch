import type { ActiveRecording } from "@app/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@app/ui/components/alert-dialog";
import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PauseIcon, PlayIcon, StopIcon } from "@app/ui/components/icons";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { useNow } from "@app/features/shared/client/clock-store";
import { elapsed, plural } from "@app/features/shared/client/format";
import { discardSpeech, stopSpeech } from "@app/features/captions/client/dictation-store";
import { useLiveStore } from "@app/features/captions/client/live-store";
import { RECORDINGS_KEY } from "@app/features/captions/client/use-transcript";

/** The one mark that says it is recording. It is drawn the same everywhere. */
export function RecordingMark({
  state,
  className,
}: {
  state: ActiveRecording["state"];
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn("relative grid size-3.5 place-items-center", className)}>
      {state === "paused" ? (
        <span className="flex gap-[3px]">
          <span className="h-2.5 w-[3px] rounded-full bg-graphite" />
          <span className="h-2.5 w-[3px] rounded-full bg-graphite" />
        </span>
      ) : (
        <>
          <span
            className={cn(
              "size-2.5 rounded-full",
              state === "recording" ? "bg-red-pencil" : "animate-pulse-soft bg-amber",
            )}
          />
          {state === "recording" && (
            <span className="absolute inset-0 animate-pulse-soft rounded-full border border-red-pencil" />
          )}
        </>
      )}
    </span>
  );
}

/** Whether what is on screen is safe. Reconnecting, unsaved and saved never look alike. */
function saving(recording: ActiveRecording, connection: string, now: number) {
  if (connection === "reconnecting") {
    return { text: "This page is reconnecting. Still recording.", tone: "text-amber" };
  }
  if (recording.unsaved > 0) {
    return {
      text: `${plural(recording.unsaved, "line")} not saved yet. Trying again.`,
      tone: "text-red-pencil",
    };
  }
  if (recording.state === "reconnecting") {
    return { text: "Lost Teams. Reconnecting; everything so far is saved.", tone: "text-amber" };
  }
  if (recording.state === "paused") {
    return {
      text:
        recording.kind === "meeting"
          ? "Capture paused. Teams may still be transcribing."
          : "Paused. Nothing said now is kept.",
      tone: "text-muted-foreground",
    };
  }
  if (recording.kind === "meeting" && recording.captionsVisible === false) {
    return {
      text: "Captions are off in Teams, so nothing is heard. Turn them on under More.",
      tone: "text-amber",
    };
  }
  if (recording.kind === "meeting" && now - (recording.lastCaptionAt ?? now) > UNHEARD_MS) {
    return {
      text: "Nothing heard for a while. If people are talking, this may be a problem with the app.",
      tone: "text-amber",
    };
  }
  return { text: "Saved", tone: "text-muted-foreground" };
}

/** Captions are on and nothing comes: after this long it may not be a silence. */
const UNHEARD_MS = 10 * 60_000;

const LABEL: Record<ActiveRecording["state"], string> = {
  recording: "Recording",
  paused: "Paused",
  reconnecting: "Reconnecting",
};

export const Elapsed = ({ since }: { since: number }) => (
  <span className="tabular-nums">{elapsed(useNow() - since)}</span>
);

/** Is it recording, is it saved, and how to stop. Always in sight while a meeting runs. */
export function RecordingBar({ recording }: { recording: ActiveRecording }) {
  const queryClient = useQueryClient();
  const connection = useLiveStore((state) => state.connection);
  const { meetingId } = recording;
  const refresh = () => queryClient.invalidateQueries({ queryKey: RECORDINGS_KEY });

  const pause = useMutation({
    mutationFn: (paused: boolean) =>
      request("/api/captions/recordings", jsonRequest("PATCH", { meetingId, paused })),
    onSettled: refresh,
  });
  const stop = useMutation({
    mutationFn: () =>
      request(`/api/captions/recordings?meeting=${encodeURIComponent(meetingId)}`, {
        method: "DELETE",
      }),
    onSettled: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ["meetings"] });
    },
  });

  const status = saving(recording, connection, useNow());
  const paused = recording.state === "paused";

  return (
    <div className="flex items-center gap-3 text-[13px] max-sm:gap-1.5">
      <span className="flex items-center gap-2 font-medium max-sm:gap-1" role="status">
        {recording.kind === "thought" && !paused ? (
          <span aria-hidden="true" className="size-2 rounded-full bg-highlight" />
        ) : (
          <RecordingMark state={recording.state} />
        )}
        {recording.kind === "thought" && recording.state === "recording" ? (
          <span className="max-[360px]:sr-only">Think aloud</span>
        ) : (
          LABEL[recording.state]
        )}
      </span>
      <Elapsed since={recording.session.startedAt} />
      <span
        aria-live="polite"
        title={status.text}
        className={cn("max-w-[min(18vw,20rem)] truncate max-md:hidden", status.tone)}
      >
        {status.text}
      </span>
      <span className="flex items-center gap-1">
        <Button
          variant={paused ? "default" : "ghost"}
          size="sm"
          className="max-sm:w-7 max-sm:p-0"
          disabled={pause.isPending}
          title={
            paused ? "Keep what is said again" : "Stop keeping what is said, for the private part"
          }
          onClick={() => {
            if (!paused && recording.kind === "thought") discardSpeech();
            pause.mutate(!paused);
          }}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
          <span className="max-sm:sr-only">{paused ? "Resume" : "Pause"}</span>
        </Button>
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button variant="outline" size="sm" disabled={stop.isPending}>
                <StopIcon />
                {recording.kind === "thought" ? "Finish" : "Stop"}
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {recording.kind === "thought" ? "Finish this page?" : "Stop recording?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {recording.kind === "thought"
                  ? "The microphone will stop. Only lines in the transcript are kept."
                  : "Everything so far is saved. You can start again on the same page."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep going</AlertDialogCancel>
              <AlertDialogAction
                action={async () => {
                  if (recording.kind === "thought" && !(await stopSpeech())) return;
                  await stop.mutateAsync();
                }}
              >
                {recording.kind === "thought" ? "Finish" : "Stop recording"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </span>
    </div>
  );
}
