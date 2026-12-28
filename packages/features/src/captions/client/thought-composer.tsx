import type { ActiveRecording } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Textarea } from "@app/ui/components/textarea";
import { cn } from "@app/ui/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CornerDownLeftIcon,
  LoaderCircleIcon,
  MicIcon,
  MicOffIcon,
} from "@app/ui/components/icons";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { createStore } from "@app/features/shared/client/create-store";
import {
  startSpeech,
  stopSpeech,
  useDictation,
} from "@app/features/captions/client/dictation-store";
import { speechSupport } from "@app/features/captions/client/speech";
import { RECORDINGS_KEY, occurrenceKey } from "@app/features/captions/client/use-transcript";

const draft = createStore({ text: "" });

/** Says a line on a page of thoughts, opening the page when it is not. */
export function useSay(sessionId?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    scope: sessionId === undefined ? undefined : { id: `thought:${sessionId}` },
    mutationFn: (line: { text?: string; meetingId?: string; title?: string; emptyId?: number }) =>
      request<ActiveRecording>("/api/captions/say", jsonRequest("POST", { ...line, sessionId })),
    onSuccess: async (_, line) => {
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      const refresh = queryClient.invalidateQueries({ queryKey: RECORDINGS_KEY });
      if (line.emptyId) {
        await refresh;
        await queryClient.invalidateQueries({ queryKey: occurrenceKey(line.emptyId) });
      }
    },
  });
}

function Microphone({ recording }: { recording: ActiveRecording }) {
  const phase = useDictation((state) => state.phase);
  const partial = useDictation((state) => state.partial);
  const language = useDictation((state) => state.language);
  const last = useDictation((state) => state.last);
  const problem = useDictation((state) => state.problem);
  const say = useSay(recording.session.id);
  const support = speechSupport();
  const off = phase === "off";
  const busy = phase === "starting" || phase === "stopping";
  if (support === "unsupported") {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Speech recognition isn’t available here. Type below or use your keyboard’s dictation
        feature.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        type="button"
        size="lg"
        variant={off ? "default" : "secondary"}
        disabled={phase === "stopping"}
        data-agent-confirm={
          off ? "Turns on your microphone and saves recognized speech to this thought." : undefined
        }
        onClick={() => {
          if (!off) {
            void stopSpeech();
            return;
          }
          startSpeech(
            (text) => say.mutateAsync({ meetingId: recording.meetingId, text }),
            (line) => draft.set(({ text }) => ({ text: [text, line].filter(Boolean).join("\n") })),
          );
        }}
      >
        {busy ? <LoaderCircleIcon className="animate-spin" /> : off ? <MicIcon /> : <MicOffIcon />}
        {off
          ? "Start microphone"
          : phase === "starting"
            ? "Cancel"
            : phase === "stopping"
              ? "Stopping…"
              : "Stop microphone"}
      </Button>
      <span role="status" className="min-w-36 flex-1 text-xs text-muted-foreground">
        {off ? (
          support === "windows" ? (
            "Mic off · Windows transcribes on this device."
          ) : (
            "Mic off · Your browser may send audio to its speech service."
          )
        ) : phase === "starting" ? (
          "Waiting for microphone access…"
        ) : phase === "stopping" ? (
          "Finishing your last phrase…"
        ) : (
          <span className="flex items-center gap-2 text-ok">
            <span className="size-2 animate-pulse-soft rounded-full bg-ok" />
            Listening ({language}) · Pause between thoughts to save each line.
          </span>
        )}
      </span>
      {problem && (
        <p role="alert" className="w-full text-[13px] text-destructive">
          {problem}
        </p>
      )}
      {(partial || last) && (
        <p className="max-h-20 w-full overflow-y-auto text-sm wrap-anywhere">
          <span className="me-2 text-xs text-muted-foreground">
            {partial ? "Hearing" : "Last phrase"}
          </span>
          {partial || last}
        </p>
      )}
    </div>
  );
}

export function ThoughtComposer({
  recording,
  question,
  empty,
}: {
  recording: ActiveRecording;
  empty?: boolean;
  /** One useful question for a pause. It can be ignored, and goes away by itself. */
  question?: string;
}) {
  const text = draft.useStore((state) => state.text);
  const { meetingId } = recording;
  const say = useSay(recording.session.id);
  const paused = recording.state !== "recording";

  function submit() {
    const line = text.trim();
    if (!line || paused || say.isPending) return;
    draft.set({ text: "" });
    say.mutate(
      { meetingId, text: line },
      {
        onError: () => draft.set(({ text }) => ({ text: [line, text].filter(Boolean).join("\n") })),
      },
    );
  }

  return (
    <form
      className={cn(
        "grid min-w-0 gap-4",
        empty
          ? "mx-auto w-full max-w-xl rounded-2xl border bg-card p-5 sm:p-7"
          : "border-t bg-shelf px-5 py-4",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {empty && (
        <div className="grid gap-2 border-b pb-5">
          <h2 className="text-2xl font-semibold tracking-tight">What’s on your mind?</h2>
          <p className="text-[13px] text-muted-foreground">
            Speak or type your thoughts. Only the text is saved.
          </p>
        </div>
      )}
      {!paused && question && (
        <p
          key={question}
          role="status"
          className="animate-rise pb-1 text-base font-medium text-ink"
        >
          {question}
        </p>
      )}
      {!paused && <Microphone recording={recording} />}
      <div className="field-surface flex items-end gap-2 p-2">
        <Textarea
          variant="bare"
          aria-label="What are you thinking?"
          rows={1}
          value={text}
          placeholder={paused ? "Resume to add a thought" : "Or type a thought and press Enter…"}
          onValueChange={(text) => draft.set({ text })}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          className={cn(
            "field-sizing-content max-h-32 min-h-8 flex-1 resize-none px-2 py-1.5",
            empty && "min-h-24 text-base",
          )}
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Keep this line"
          disabled={paused || say.isPending || !text.trim()}
        >
          <CornerDownLeftIcon />
        </Button>
      </div>
      {say.isError && (
        <p role="alert" className="text-[13px] text-red-pencil">
          {say.error.message}
        </p>
      )}
    </form>
  );
}
