import type { GraphNode, GraphQuote, NodeType, Outcome } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Kbd } from "@app/ui/components/kbd";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@app/ui/components/panel";
import { Textarea } from "@app/ui/components/textarea";
import { ArrowUpRightIcon, LoaderCircleIcon, RotateCcwIcon, SparklesIcon } from "lucide-react";
import { useMemo } from "react";
import { askForAccount } from "../../shared/client/account-need";
import { ApiError, jsonRequest, request } from "../../shared/client/api-request";
import { useNow } from "../../shared/client/clock-store";
import { createStore } from "../../shared/client/create-store";
import { FlowDrawing } from "../../shared/client/flow/flow-drawing";
import type { LooseLine } from "../../shared/client/sketch/flow-scene";
import { buildFlow } from "../../shared/flow/flow-model";

type Item = {
  type: NodeType;
  status: string;
  outcome: Outcome;
  title: string;
  quote: string;
  topic: string | null;
};

/** What a ready-made sentence comes to, for when Copilot cannot be asked. */
const READY_MADE = {
  text: "Let's launch in March, but I'm worried about cost",
  items: [
    {
      type: "proposal",
      status: "proposed",
      outcome: "open",
      title: "Launch in March",
      quote: "Let's launch in March",
      topic: "Launch",
    },
    {
      type: "risk",
      status: "raised",
      outcome: "open",
      title: "It may cost too much",
      quote: "I'm worried about cost",
      topic: "Budget",
    },
  ] satisfies Item[],
};

type Phase = "blank" | "thinking" | "drawn" | "nothing";

const thought = createStore({
  draft: "",
  phase: "blank" as Phase,
  said: "",
  items: [] as Item[],
  /** The app could not ask Copilot, so this is the example and not what was typed. */
  readyMade: false,
  startedAt: 0,
});

let abort: AbortController | undefined;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function playReadyMade() {
  thought.set({
    phase: "thinking",
    said: READY_MADE.text,
    items: [],
    readyMade: true,
    startedAt: Date.now(),
  });
  await wait(1_900);
  if (thought.get().said !== READY_MADE.text) return;
  thought.set({ phase: "drawn", items: READY_MADE.items });
}

/** Sends one sentence through the same step a meeting goes through. Nothing is kept. */
async function say(text: string) {
  const said = text.trim();
  if (!said) return;
  abort?.abort();
  const controller = new AbortController();
  abort = controller;
  thought.set({ phase: "thinking", said, items: [], readyMade: false, startedAt: Date.now() });
  try {
    const { items } = await request<{ items: Item[] }>("/api/graph/preview", {
      ...jsonRequest("POST", { text: said }),
      signal: controller.signal,
    });
    thought.set(items.length > 0 ? { phase: "drawn", items } : { phase: "nothing" });
  } catch (error) {
    if (controller.signal.aborted) return;
    // The pencil keeps moving while the question is open; without an account the example plays.
    if (error instanceof ApiError && error.code === "account") {
      askForAccount(
        () => void say(said),
        () => void playReadyMade(),
      );
    } else await playReadyMade();
  }
}

export function clearThought() {
  abort?.abort();
  thought.reset();
}

const ME = "local:me";

/** The drawing of one sentence: loose while the app thinks, then pulled apart into what it holds. */
function Drawing() {
  const phase = thought.useStore((state) => state.phase);
  const said = thought.useStore((state) => state.said);
  const items = thought.useStore((state) => state.items);

  const { flow, loose } = useMemo(() => {
    const topics = [...new Set(items.flatMap((item) => (item.topic ? [item.topic] : [])))];
    const base = {
      graphId: 0,
      origin: "stated",
      confidence: 1,
      people: [],
      createdAt: 0,
      updatedAt: 0,
    };
    const nodes = [
      ...topics.map((title) => ({
        ...base,
        id: `topic:${title}`,
        rootId: title,
        type: "topic",
        status: "open",
        attrs: {},
        title,
        topicId: null,
      })),
      ...items.map((item, index) => ({
        ...base,
        id: `item:${index}`,
        rootId: `item:${index}`,
        type: item.type,
        status: item.status,
        attrs: {},
        title: item.title,
        topicId: item.topic ? `topic:${item.topic}` : null,
      })),
    ] as unknown as GraphNode[];
    const quotes = items.map((_, index): GraphQuote => ({
      nodeId: `item:${index}`,
      sessionId: 1,
      captionId: index === 0 ? "said" : `said-${index}`,
      quote: said,
      speakerId: ME,
      speaker: "You",
      saidAt: index,
    }));
    const parts = Math.max(1, Math.min(3, said.split(/,|\band\b|\bbut\b/).length));
    const loose: LooseLine[] =
      phase === "thinking" || phase === "nothing"
        ? Array.from({ length: parts }, (_, index) => ({
            line: `1:${index === 0 ? "said" : `said-${index}`}`,
            speaker: ME,
            colour: index,
            words: Math.ceil(said.split(/\s+/).length / parts) + 4,
            saying: phase === "thinking",
            passedOver: false,
          }))
        : [];
    return {
      loose,
      flow: buildFlow({ nodes, quotes, speakers: [{ key: ME, name: "You" }], talking: [ME] }),
    };
  }, [items, said, phase]);

  return (
    <FlowDrawing flow={flow} loose={loose} solo minHeight={300} className="h-[34vh] min-h-72" />
  );
}

/** The mark that waits on a blank page. */
function Thinking() {
  const startedAt = thought.useStore((state) => state.startedAt);
  const slow = useNow() - startedAt > 9_000;
  return <>{slow ? "Still thinking about it…" : "Working out what you said…"}</>;
}

/**
 * Say one thing: the first thing the app ever draws is the person's own thought. It is not kept unless
 * they ask.
 */
export function SayOneThing({
  keep,
  keeping,
  first,
}: {
  /** Makes it a page of the sketchbook, ready to go on with. */
  keep: (text: string) => void;
  keeping: boolean;
  /** Nothing has been recorded yet, so this is the whole page. */
  first: boolean;
}) {
  const draft = thought.useStore((state) => state.draft);
  const phase = thought.useStore((state) => state.phase);
  const said = thought.useStore((state) => state.said);
  const readyMade = thought.useStore((state) => state.readyMade);
  const blank = phase === "blank";

  return (
    <section aria-label="Say one thing" className="grid gap-3">
      <Panel>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void say(draft);
          }}
        >
          <PanelHeader>
            <PanelTitle className="flex items-center gap-2.5">
              <SparklesIcon className="size-5 text-highlight" aria-hidden="true" />
              <label htmlFor="one-thing">Quick capture</label>
            </PanelTitle>
            <span className="text-xs text-muted-foreground tabular-nums">{draft.length} / 600</span>
          </PanelHeader>
          <PanelBody>
            <Textarea
              id="one-thing"
              rows={1}
              value={draft}
              maxLength={600}
              autoComplete="off"
              placeholder={
                first ? "What’s on your mind?" : "Capture an idea, question or decision…"
              }
              onValueChange={(draft) => thought.set({ draft: draft.replace(/\n/g, " ") })}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (phase !== "thinking") void say(draft);
              }}
              className={
                first
                  ? "field-sizing-content min-h-28 resize-none p-4 text-lg tracking-tight"
                  : "field-sizing-content min-h-16 resize-none p-4"
              }
            />
          </PanelBody>
          <PanelFooter className="justify-between">
            <span className="text-xs text-muted-foreground">
              Preview with Copilot before saving.
            </span>
            <div className="flex items-center gap-3">
              <Kbd className="hidden sm:inline-flex">Enter</Kbd>
              <Button type="submit" size="lg" disabled={!draft.trim() || phase === "thinking"}>
                Preview{" "}
                {phase === "thinking" ? (
                  <LoaderCircleIcon className="animate-spin" />
                ) : (
                  <ArrowUpRightIcon />
                )}
              </Button>
            </div>
          </PanelFooter>
        </form>
      </Panel>

      {!blank && (
        <div className="animate-rise">
          <Drawing />
          <div className="flex min-h-10 flex-wrap items-center gap-3 text-sm">
            <p role="status" className="mr-auto text-muted-foreground">
              {phase === "thinking" && <Thinking />}
              {phase === "nothing" && "Try an idea, a worry or a decision."}
              {phase === "drawn" &&
                (readyMade
                  ? `An example: “${said}”. Your own words need a GitHub account with Copilot.`
                  : "Nothing is kept unless you say so.")}
            </p>
            {phase === "drawn" && !readyMade && (
              <Button disabled={keeping} onClick={() => keep(said)}>
                Keep this
              </Button>
            )}
            {phase !== "thinking" && (
              <Button variant="ghost" onClick={clearThought}>
                <RotateCcwIcon /> Start over
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
