import type { ActiveRecording } from "@app/contracts";
import { useNow } from "@app/features/shared/client/clock-store";
import { RestingLine } from "@app/features/shared/client/sketch/scribble";

const LONG_WAIT_MS = 4 * 60_000;
const PROBLEM_MS = 10 * 60_000;

/** The most anxious moment: has it worked? Silence has to look different from captions being off. */
export function WaitingForWords({ recording }: { recording: ActiveRecording }) {
  const waited = useNow() - recording.session.startedAt;
  const thought = recording.kind === "thought";
  const off = recording.captionsVisible === false && recording.state === "recording";

  return (
    <div className="grid h-full place-content-center justify-items-center gap-5 p-8 text-center">
      {!thought && <RestingLine lifted={off} />}
      {off ? (
        <div role="status" className="grid max-w-sm gap-2">
          <p className="font-serif text-3xl leading-tight tracking-tight">Captions are off</p>
          <p className="text-sm text-muted-foreground">
            In Teams, choose <b>More</b>, then <b>Language and speech</b>, then{" "}
            <b>Turn on live captions</b>. This picks up by itself.
          </p>
        </div>
      ) : (
        <div role="status" className="grid max-w-sm gap-2">
          <p className="font-serif text-3xl leading-tight tracking-tight wrap-anywhere">
            {thought
              ? "What are you thinking about?"
              : recording.state === "paused"
                ? "Capture paused"
                : "Waiting for Teams transcription"}
          </p>
          <p className="text-sm text-muted-foreground">
            {thought
              ? recording.state === "paused"
                ? "Resume to add more thoughts."
                : "Speak with the microphone on, or type a thought below. Only text is saved."
              : recording.state === "paused"
                ? "Boardroom Sketch is paused. Teams may still be transcribing."
                : waited > PROBLEM_MS
                  ? "No transcript has arrived. Check the meeting and your Work IQ access."
                  : waited > LONG_WAIT_MS
                    ? "Check that Teams transcription is running and you joined with the selected work account."
                    : "Words usually arrive 15–60 seconds after speech, sometimes later."}
          </p>
        </div>
      )}
    </div>
  );
}
