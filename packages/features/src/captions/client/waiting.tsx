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
            {thought ? "What are you thinking about?" : `Listening to ${recording.title}`}
          </p>
          <p className="text-sm text-muted-foreground">
            {thought
              ? recording.state === "paused"
                ? "Resume to add more thoughts."
                : "Speak with the microphone on, or type a thought below. Only text is saved."
              : waited > PROBLEM_MS
                ? "Still connected, but nothing has come through. If people are talking and captions show in Teams, this may be a problem with the app and not your settings."
                : waited > LONG_WAIT_MS
                  ? "Still connected. Are captions on, and in the right language?"
                  : "Connected. Waiting for someone to speak."}
          </p>
        </div>
      )}
    </div>
  );
}
