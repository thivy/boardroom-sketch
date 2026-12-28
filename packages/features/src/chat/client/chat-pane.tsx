import { Button } from "@app/ui/components/button";
import { InputGroup } from "@app/ui/components/input-group";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { Textarea } from "@app/ui/components/textarea";
import { cn } from "@app/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpIcon, NewChatIcon, StopIcon, XIcon } from "@app/ui/components/icons";
import type { ReactNode } from "react";
import { askForAccount } from "@app/features/shared/client/account-need";
import { ApiError, request } from "@app/features/shared/client/api-request";
import {
  ask,
  chatKeyOf,
  setChatDraft,
  startAgain,
  stopChat,
  useChatStore,
  type ChatView,
} from "@app/features/chat/client/chat-store";
import { Prose } from "@app/features/chat/client/prose";

const QUESTIONS = [
  "What did I miss?",
  "Why did we decide that?",
  "What was left unanswered?",
  "Write a short message for somebody who was not there",
];

const Message = ({ mine, children }: { mine: boolean; children: ReactNode }) => (
  <li className={cn("flex text-[14.5px] leading-relaxed", mine && "justify-end")}>
    <div className={mine ? "max-w-[88%] rounded-2xl bg-secondary px-4 py-3" : "min-w-0"}>
      {children}
    </div>
  </li>
);

/** A conversation about one meeting. It is kept with the meeting, one for each GitHub account. */
export function ChatPane({ occurrenceId, onClose }: { occurrenceId: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const draft = useChatStore((state) => state.draft);
  const busy = useChatStore((state) => state.busy);
  const asking = useChatStore((state) =>
    state.asking?.occurrenceId === occurrenceId ? state.asking : undefined,
  );
  const question = useEntrance("detail");
  const chat = useQuery({
    queryKey: chatKeyOf(occurrenceId),
    queryFn: () => request<ChatView>(`/api/chat?occurrence=${occurrenceId}`),
    retry: false,
  });
  const messages = chat.data?.messages ?? [];
  const previous = messages.at(-1);
  const changed = !!previous && (previous.model ?? null) !== chat.data?.model;
  const needsAccount = chat.error instanceof ApiError && chat.error.code === "account";
  // The question is stored before it is answered, so it would show twice while the answer comes.
  const shown =
    asking && messages.at(-1)?.role === "user" && messages.at(-1)?.text === asking.question
      ? messages.slice(0, -1)
      : messages;
  const empty = shown.length === 0 && !asking;
  const send = (text: string) => {
    if (changed) return setChatDraft(text);
    void ask(queryClient, occurrenceId, text);
  };

  return (
    <section aria-label="Ask about this meeting" className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-1 px-5 pt-5 pb-2">
        <h2 className="mr-auto text-lg font-semibold tracking-tight">Ask about it</h2>
        {!empty && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void startAgain(queryClient, occurrenceId)}
          >
            <NewChatIcon /> New chat
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </header>

      <ScrollArea className="flex-1" contentClassName="px-5 py-3" aria-label="Messages">
        {needsAccount ? (
          <div className="grid justify-items-start gap-3 text-sm">
            <p className="text-muted-foreground">
              Answers come from GitHub Copilot, so it needs an account first.
            </p>
            <Button onClick={() => askForAccount(() => void chat.refetch())}>
              Choose an account
            </Button>
          </div>
        ) : empty ? (
          <ul className="grid gap-2">
            {QUESTIONS.map((question) => (
              <li key={question}>
                <Button
                  variant="bare"
                  size="auto"
                  onClick={() => send(question)}
                  className="w-full justify-start rounded-xl bg-card px-3 py-3 text-left text-sm whitespace-normal hover:bg-secondary"
                >
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid gap-6" role="log" aria-label="Conversation">
            {shown.map((message) => (
              <Message key={message.id} mine={message.role === "user"}>
                <Prose text={message.text} />
                {message.role === "assistant" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {message.model ?? "Model not recorded"}
                  </p>
                )}
              </Message>
            ))}
            {asking && (
              <>
                <Message mine>
                  <div ref={question}>
                    <Prose text={asking.question} />
                  </div>
                </Message>
                <Message mine={false}>
                  {asking.answer && <Prose text={asking.answer} />}
                  {asking.failed ? (
                    <p role="alert" className="text-red-pencil">
                      {asking.failed}{" "}
                      <button
                        type="button"
                        className="font-medium underline"
                        onClick={() => send(asking.question)}
                      >
                        Try again
                      </button>
                    </p>
                  ) : (
                    !asking.answer && (
                      <p className="animate-pulse-soft text-sm text-graphite">Thinking…</p>
                    )
                  )}
                </Message>
              </>
            )}
          </ul>
        )}
        {/* A new function on every render, so the view follows the answer as it grows. */}
        <div ref={(end) => (asking ? end?.scrollIntoView({ block: "end" }) : undefined)} />
      </ScrollArea>

      {changed && !busy && (
        <div className="grid gap-2 px-3 text-sm">
          <p>
            Ask changed. Type a question, then choose. A new chat keeps these messages here but
            won’t send them to the new model.
          </p>
          {previous.model && (
            <Button
              disabled={!draft.trim()}
              variant="outline"
              className="h-auto whitespace-normal wrap-anywhere py-1.5"
              onClick={() => void ask(queryClient, occurrenceId, draft, "continue")}
            >
              Continue · {previous.model}
            </Button>
          )}
          <Button
            disabled={!draft.trim()}
            className="h-auto whitespace-normal wrap-anywhere py-1.5"
            onClick={() => void ask(queryClient, occurrenceId, draft, "new")}
          >
            New chat · {chat.data?.model ?? "Default"}
          </Button>
        </div>
      )}
      <InputGroup
        render={<form />}
        aria-label="Ask a question"
        className="m-4 w-auto items-end gap-2 rounded-2xl p-2.5 pl-4"
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <Textarea
          variant="bare"
          aria-label="Your question"
          rows={1}
          value={draft}
          placeholder="Ask anything about this meeting"
          onValueChange={setChatDraft}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send(draft);
          }}
          className="field-sizing-content max-h-40 min-h-8 flex-1 resize-none py-1 text-[14.5px]"
        />
        {busy ? (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Stop"
            onClick={stopChat}
          >
            <StopIcon />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!draft.trim() || needsAccount || changed}
          >
            <ArrowUpIcon />
          </Button>
        )}
      </InputGroup>
    </section>
  );
}
