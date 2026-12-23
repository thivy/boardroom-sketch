import type { ActiveRecording } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Textarea } from "@app/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CornerDownLeftIcon } from "lucide-react";
import { jsonRequest, request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { RECORDINGS_KEY } from "./use-transcript";

const draft = createStore({ text: "" });

/** Says a line on a page of thoughts, opening the page when it is not. */
export function useSay() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (line: { text?: string; meetingId?: string; title?: string }) =>
      request<ActiveRecording>("/api/captions/say", jsonRequest("POST", line)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RECORDINGS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

/** Where somebody thinks aloud by typing. Each line is kept as if it had been said. */
export function ThoughtComposer({
  meetingId,
  question,
}: {
  meetingId: string;
  /** One useful question for a pause. It can be ignored, and goes away by itself. */
  question?: string;
}) {
  const text = draft.useStore((state) => state.text);
  const say = useSay();

  function submit() {
    const line = text.trim();
    if (!line || say.isPending) return;
    draft.set({ text: "" });
    say.mutate({ meetingId, text: line }, { onError: () => draft.set({ text: line }) });
  }

  return (
    <form
      className="grid gap-1.5 border-t px-5 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {question && (
        <p
          key={question}
          role="status"
          className="font-pencil animate-write pb-1 text-[23px] leading-[1.1] text-ink"
        >
          {question}
        </p>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          variant="bare"
          aria-label="What are you thinking?"
          rows={2}
          value={text}
          placeholder="And then…"
          onValueChange={(text) => draft.set({ text })}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          className="font-pencil min-h-16 flex-1 resize-none text-[25px] leading-tight placeholder:text-muted-foreground/70"
        />
        <Button type="submit" size="icon" aria-label="Keep this line" disabled={!text.trim()}>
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
