import type { ActiveRecording } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { InputGroup } from "@app/ui/components/input-group";
import { useEntrance } from "@app/ui/components/motion";
import { Panel, PanelTitle } from "@app/ui/components/panel";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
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
  switchMicrophone,
  useDictation,
} from "@app/features/captions/client/dictation-store";
import {
  allowMicrophones,
  refreshMicrophones,
  useMicrophones,
} from "@app/features/captions/client/microphones";
import { speechSupport, supportsInputSelection } from "@app/features/captions/client/speech";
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

function Microphone({ recording, deviceId }: { recording: ActiveRecording; deviceId: string }) {
  const phase = useDictation((state) => state.phase);
  const partial = useDictation((state) => state.partial);
  const language = useDictation((state) => state.language);
  const last = useDictation((state) => state.last);
  const problem = useDictation((state) => state.problem);
  const switching = useDictation((state) => state.switching);
  const inputs = useMicrophones((state) => state.inputs);
  const needsAccess = useMicrophones((state) => state.needsAccess);
  const requesting = useMicrophones((state) => state.requesting);
  const listProblem = useMicrophones((state) => state.problem);
  const say = useSay(recording.session.id);
  const support = speechSupport();
  const off = phase === "off";
  const busy = switching || phase === "starting" || phase === "stopping";
  if (support === "unsupported") {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Speech recognition isn’t available here. Type below or use your keyboard’s dictation
        feature.
      </p>
    );
  }
  const callbacks = {
    save: (text: string) => say.mutateAsync({ meetingId: recording.meetingId, text }),
    recover: (line: string) =>
      draft.set(({ text }) => ({ text: [text, line].filter(Boolean).join("\n") })),
  };
  const selectable = supportsInputSelection();
  const missing = !!deviceId && !inputs.some((device) => device.id === deviceId);
  const items = [
    { value: "default", label: "Default microphone", disabled: false },
    ...inputs.map(({ id, label }) => ({ value: id, label, disabled: false })),
    ...(missing ? [{ value: deviceId, label: "Unavailable microphone", disabled: true }] : []),
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        type="button"
        size="lg"
        variant={off ? "default" : "secondary"}
        disabled={switching || phase === "stopping" || (off && (requesting || missing))}
        data-agent-confirm={
          off ? "Turns on your microphone and saves recognized speech to this thought." : undefined
        }
        onClick={() => {
          if (!off) {
            void stopSpeech();
            return;
          }
          startSpeech(deviceId, callbacks);
        }}
      >
        {busy ? <LoaderCircleIcon className="animate-spin" /> : off ? <MicIcon /> : <MicOffIcon />}
        {switching
          ? "Switching…"
          : off
            ? "Start microphone"
            : phase === "starting"
              ? "Cancel"
              : phase === "stopping"
                ? "Stopping…"
                : "Stop microphone"}
      </Button>
      {selectable && (
        <div className="min-w-0 flex-[1_1_13rem]">
          <Select
            value={deviceId || "default"}
            items={items}
            disabled={busy || requesting}
            onOpenChange={(open) => {
              if (open) void refreshMicrophones();
            }}
            onValueChange={(value, details) => {
              if (details.source === "agent" && !off) return details.cancel();
              if (!value) return;
              const next = value === "default" ? "" : value;
              if (next !== deviceId) void switchMicrophone(next, callbacks);
            }}
          >
            <SelectTrigger aria-label="Microphone input" />
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
                  <span className="min-w-0 whitespace-normal wrap-anywhere">{item.label}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {needsAccess && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={requesting || busy}
          data-agent-confirm="Briefly accesses the microphone to list available audio inputs."
          onClick={allowMicrophones}
        >
          {requesting ? "Checking access…" : "Show microphones"}
        </Button>
      )}
      <span role="status" className="min-w-36 flex-1 text-xs text-muted-foreground">
        {switching ? (
          "Finishing your last phrase before switching…"
        ) : off ? (
          support === "windows" ? (
            "Mic off · Windows transcribes on this device."
          ) : (
            <>
              Mic off · Your browser may send audio to its speech service.
              {!selectable && " Change the input in your browser settings."}
            </>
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
      {(problem || listProblem || missing) && (
        <p role="alert" className="w-full text-[13px] text-destructive">
          {problem ||
            listProblem ||
            "The selected microphone is unavailable. Choose another input."}
        </p>
      )}
      {(partial || last) && (
        <ScrollArea className="max-h-20 w-full text-sm wrap-anywhere" aria-label="Speech preview">
          <span className="me-2 text-xs text-muted-foreground">
            {partial ? "Hearing" : "Last phrase"}
          </span>
          {partial || last}
        </ScrollArea>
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
  const deviceId = useMicrophones((state) => state.selected);
  const { meetingId } = recording;
  const say = useSay(recording.session.id);
  const paused = recording.state !== "recording";
  const prompt = useEntrance("detail");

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
    <Panel
      render={<form />}
      variant={empty ? "raised" : "sticky"}
      className={cn("grid gap-4", empty ? "mx-auto w-full max-w-xl p-5 sm:p-7" : "px-4 pt-2 pb-4")}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {empty && (
        <div className="grid gap-2 pb-2">
          <PanelTitle className="font-serif text-2xl">What’s on your mind?</PanelTitle>
          <p className="text-[13px] text-muted-foreground">
            Speak or type your thoughts. Only the text is saved.
          </p>
        </div>
      )}
      {!paused && question && (
        <p
          key={question}
          ref={prompt}
          role="status"
          className="pb-1 text-base font-medium text-ink"
        >
          {question}
        </p>
      )}
      {!paused && <Microphone recording={recording} deviceId={deviceId} />}
      <InputGroup aria-label="Thought input" className="items-end gap-2 rounded-2xl p-2.5">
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
      </InputGroup>
      {say.isError && (
        <p role="alert" className="text-[13px] text-red-pencil">
          {say.error.message}
        </p>
      )}
    </Panel>
  );
}
