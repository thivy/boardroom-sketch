import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpIcon, PlusIcon, SquareIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { askForAccount } from "../../shared/client/account-need";
import { ApiError, request } from "../../shared/client/api-request";
import {
  ask,
  chatKeyOf,
  setChatDraft,
  startAgain,
  stopChat,
  useChatStore,
  type ChatView,
} from "./chat-store";
import { Prose } from "./prose";

const QUESTIONS = [
  "What did I miss?",
  "Why did we decide that?",
  "What was left unanswered?",
  "Write a short message for somebody who was not there",
];

const Message = ({ mine, children }: { mine: boolean; children: ReactNode }) => (
  <li className={cn("flex text-[14.5px] leading-relaxed", mine && "justify-end")}>
    <div
      className={mine ? "max-w-[88%] rounded-3xl rounded-br-lg bg-secondary px-4 py-2" : "min-w-0"}
    >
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
  const chat = useQuery({
    queryKey: chatKeyOf(occurrenceId),
    queryFn: () => request<ChatView>(`/api/chat?occurrence=${occurrenceId}`),
    retry: false,
  });
  const messages = chat.data?.messages ?? [];
  const needsAccount = chat.error instanceof ApiError && chat.error.code === "account";
  // The question is stored before it is answered, so it would show twice while the answer comes.
  const shown =
    asking && messages.at(-1)?.role === "user" && messages.at(-1)?.text === asking.question
      ? messages.slice(0, -1)
      : messages;
  const empty = shown.length === 0 && !asking;
  const send = (text: string) => void ask(queryClient, occurrenceId, text);

  return (
    <section
      aria-label="Ask about this meeting"
      className="flex h-full min-h-0 animate-slide-in flex-col"
    >
      <header className="flex items-center gap-1 px-5 pt-5 pb-2">
        <h2 className="font-ink mr-auto text-2xl leading-tight font-medium text-ink">
          Ask about it
        </h2>
        {!empty && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void startAgain(queryClient, occurrenceId)}
          >
            <PlusIcon /> New chat
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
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
          <ul className="grid gap-1">
            {QUESTIONS.map((question) => (
              <li key={question}>
                <button
                  type="button"
                  onClick={() => send(question)}
                  className="font-pencil w-full rounded-2xl px-3 py-1.5 text-left text-[23px] leading-tight text-foreground/80 hover:bg-secondary hover:text-foreground"
                >
                  {question}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid gap-5" role="log" aria-label="Conversation">
            {shown.map((message) => (
              <Message key={message.id} mine={message.role === "user"}>
                <Prose text={message.text} />
              </Message>
            ))}
            {asking && (
              <>
                <Message mine>
                  <Prose text={asking.question} />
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
                      <p className="font-pencil animate-pulse-soft text-2xl text-graphite">
                        Thinking…
                      </p>
                    )
                  )}
                </Message>
              </>
            )}
          </ul>
        )}
        {/* A new function on every render, so the view follows the answer as it grows. */}
        <div ref={(end) => (asking ? end?.scrollIntoView({ block: "end" }) : undefined)} />
      </div>

      <form
        className="m-3 flex items-end gap-2 rounded-3xl border bg-card/80 p-2 pl-4"
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <textarea
          aria-label="Your question"
          rows={1}
          value={draft}
          placeholder="Ask anything about this meeting"
          onChange={(event) => setChatDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send(draft);
          }}
          className="field-sizing-content max-h-40 min-h-8 flex-1 resize-none bg-transparent py-1 text-[14.5px] outline-none placeholder:text-muted-foreground"
        />
        {busy ? (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Stop"
            onClick={stopChat}
          >
            <SquareIcon />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!draft.trim() || needsAccount}
          >
            <ArrowUpIcon />
          </Button>
        )}
      </form>
    </section>
  );
}
