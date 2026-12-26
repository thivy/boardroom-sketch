import {
  captionKey,
  speakerKey,
  type Gap,
  type OccurrenceCaption,
  type Outcome,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@app/ui/components/dropdown-menu";
import { cn, vars } from "@app/ui/lib/utils";
import { ArrowDownIcon, EllipsisIcon } from "@app/ui/components/icons";
import { createContext, memo, useContext, useMemo, useRef } from "react";
import { useNow, useRecently } from "../../shared/client/clock-store";
import { clockTime, duration, plural } from "../../shared/client/format";
import { useMeetingFocus } from "../../shared/client/meeting-focus";
import { usePlayback } from "../../shared/client/playback-store";
import { RestingLine } from "../../shared/client/sketch/scribble";
import { pencilVar } from "../../shared/client/theme";
import { coloursOf } from "../../shared/flow/palette";
import { useLiveStore } from "./live-store";
import { Minimap } from "./minimap";
import { askToRemove } from "./remove-line-dialog";
import { followNewest, lookAround, noteLines, useTranscriptView } from "./transcript-view-store";

/** A line that changed this recently is still being said. */
const SAYING_MS = 2_600;
/** One person's words are broken up here, so a monologue stays readable. */
const PARAGRAPH_CHARS = 420;
const SILENCE_MS = 45_000;

type Turn = {
  key: string;
  speaker: string;
  name: string;
  at: number;
  lines: OccurrenceCaption[];
};

type Entry =
  | { kind: "turn"; key: string; turn: Turn }
  | { kind: "gap"; key: string; gap: Gap }
  | { kind: "silence"; key: string; ms: number }
  | { kind: "joined"; key: string }
  | { kind: "understood"; key: string };

const keyOf = (caption: OccurrenceCaption) => captionKey(caption.sessionId, caption.id);
type LineTools = {
  capture: (line: OccurrenceCaption) => void;
  links: (line: OccurrenceCaption) => React.ReactNode;
};
const Tools = createContext<LineTools | undefined>(undefined);

/** Lines as people read them: who spoke, in paragraphs, with everything that is missing marked. */
export function entriesOf(
  captions: readonly OccurrenceCaption[],
  gaps: readonly Gap[],
  { joinedAfter, understoodFrom }: { joinedAfter?: string; understoodFrom?: number } = {},
): Entry[] {
  const entries: Entry[] = [];
  const waiting = [...gaps];
  let turn: Turn | undefined;
  let chars = 0;
  let before: OccurrenceCaption | undefined;

  for (const caption of captions) {
    let broken = false;
    if (
      understoodFrom !== undefined &&
      before &&
      before.startedAt < understoodFrom &&
      caption.startedAt >= understoodFrom
    ) {
      entries.push({ kind: "understood", key: "understood" });
      broken = true;
    }
    while (waiting.length > 0 && waiting[0].startedAt <= caption.startedAt) {
      const gap = waiting.shift()!;
      entries.push({ kind: "gap", key: `gap-${gap.id}`, gap });
      broken = true;
    }
    const quiet = before ? caption.startedAt - before.at : 0;
    if (!broken && quiet > SILENCE_MS && before?.sessionId === caption.sessionId) {
      entries.push({ kind: "silence", key: `quiet-${keyOf(caption)}`, ms: quiet });
      broken = true;
    }
    const speaker = speakerKey(caption);
    if (!turn || broken || turn.speaker !== speaker || chars > PARAGRAPH_CHARS) {
      turn = {
        key: keyOf(caption),
        speaker,
        name: caption.speaker || "Unknown speaker",
        at: caption.startedAt,
        lines: [],
      };
      entries.push({ kind: "turn", key: turn.key, turn });
      chars = 0;
    }
    turn.lines.push(caption);
    chars += caption.text.length;
    before = caption;
    if (joinedAfter === keyOf(caption)) {
      entries.push({ kind: "joined", key: "joined" });
      turn = undefined;
    }
  }
  for (const gap of waiting) entries.push({ kind: "gap", key: `gap-${gap.id}`, gap });
  return entries;
}

const GAP_TEXT: Record<Gap["kind"], string> = {
  paused: "Paused",
  captions_off: "Captions were off",
  lost: "Connection to Teams was lost",
  asleep: "The computer was asleep",
};

const MEANING_CLASS: Record<Outcome, string> = {
  agreed: "text-ink",
  open: "text-foreground",
  contested:
    "text-foreground decoration-red-pencil/70 underline decoration-wavy underline-offset-4",
  dropped: "text-muted-foreground line-through decoration-1",
};
const MEANING_LABEL: Record<Outcome, string> = {
  agreed: "became something agreed",
  open: "became an open item",
  contested: "is contested",
  dropped: "was dropped",
};

const Line = memo(function Line({
  caption,
  saved,
  apart,
}: {
  caption: OccurrenceCaption;
  saved: boolean;
  /** One person's thoughts are separate lines, not a paragraph. */
  apart: boolean;
}) {
  const key = keyOf(caption);
  const tools = useContext(Tools);
  // In a replay nobody knows yet what a line will come to.
  const replaying = usePlayback((state) => state.mode !== "off");
  const known = useMeetingFocus((state) => state.meaning.get(key));
  const meaning = replaying ? undefined : known;
  const lit = useMeetingFocus((state) => state.lines.has(key));
  const asked = useMeetingFocus((state) =>
    state.goTo?.line === key ? state.goTo.nonce : undefined,
  );
  const saying = useRecently(caption.at, SAYING_MS);

  return (
    <span
      key={asked}
      data-line={key}
      ref={
        asked === undefined ? undefined : (element) => element?.scrollIntoView({ block: "center" })
      }
      className={cn(
        "group/line relative rounded-md transition-colors duration-700",
        saying
          ? "text-base leading-snug font-medium text-foreground"
          : meaning
            ? MEANING_CLASS[meaning]
            : "text-muted-foreground",
        apart && "block pb-2 leading-snug",
        lit && "bg-[color-mix(in_srgb,var(--ink)_14%,transparent)] text-foreground",
      )}
      title={meaning ? `This ${MEANING_LABEL[meaning]}` : undefined}
    >
      {caption.text}
      {tools?.links(caption)}
      {!saved && (
        <span className="ml-1 rounded-full bg-red-pencil/12 px-1.5 text-[11px] text-red-pencil no-underline">
          not saved yet
        </span>
      )}
      <DropdownMenu
        onAction={(value) => {
          if (value === "copy") void navigator.clipboard.writeText(caption.text);
          else if (value === "visual") tools?.capture(caption);
          else if (value === "remove") askToRemove(caption);
        }}
      >
        <DropdownMenuTrigger
          aria-label={`More about “${caption.text.slice(0, 40)}”`}
          className="absolute -right-1 -bottom-1 z-10 grid size-6 place-items-center rounded-full border bg-popover text-muted-foreground opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
        >
          <EllipsisIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem value="copy">Copy</DropdownMenuItem>
          {tools && saved && <DropdownMenuItem value="visual">Add visual note</DropdownMenuItem>}
          <DropdownMenuItem value="remove">Remove this line…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>{" "}
    </span>
  );
});

const TurnBlock = memo(function TurnBlock({
  turn,
  colour,
  solo,
}: {
  turn: Turn;
  colour: number;
  solo: boolean;
}) {
  const unsaved = useLiveStore((state) => state.unsaved);
  return (
    <li className="grid grid-cols-[7px_1fr] gap-x-2.5 [contain-intrinsic-block-size:auto_80px] [content-visibility:auto]">
      <span
        aria-hidden="true"
        className="mt-1.5 size-[7px] rounded-full bg-(--speaker)"
        style={vars({ "--speaker": pencilVar(colour) })}
      />
      <div className="min-w-0 pb-0.5">
        <p className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
          <span className="truncate font-semibold">{solo ? "" : turn.name}</span>
          <time className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {clockTime(turn.at)}
          </time>
        </p>
        <div className="text-[13.5px] leading-[1.6] text-pretty break-words">
          {turn.lines.map((caption) => (
            <Line
              key={keyOf(caption)}
              caption={caption}
              saved={!unsaved.has(keyOf(caption))}
              apart={solo}
            />
          ))}
        </div>
      </div>
    </li>
  );
});

function Marker({
  tone = "text-muted-foreground",
  children,
}: {
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <li className={cn("flex items-center gap-3 py-1 text-[12.5px]", tone)}>
      <span aria-hidden="true" className="h-px flex-1 bg-current opacity-30" />
      {children}
      <span aria-hidden="true" className="h-px flex-1 bg-current opacity-30" />
    </li>
  );
}

/** Nobody has said anything for a while: the line rests and breathes again. */
function Quiet({ since }: { since: number }) {
  const talking = useRecently(since, SILENCE_MS);
  return talking ? null : <Resting since={since} />;
}

function Resting({ since }: { since: number }) {
  const quiet = useNow() - since;
  return (
    <div className="grid justify-items-center gap-1 pt-6 text-center text-[12.5px] text-muted-foreground">
      <RestingLine className="max-w-52" />
      Quiet for {duration(quiet)}
    </div>
  );
}

export type TranscriptPaneProps = {
  tools?: LineTools;
  captions: readonly OccurrenceCaption[];
  gaps: readonly Gap[];
  /** Everybody who spoke, in the order they first did; it decides whose pencil is which. */
  speakers: readonly { key: string; name: string }[];
  live: boolean;
  /** One voice needs no names. */
  solo?: boolean;
  /** When the app began to understand it, when that was part way through. */
  understoodFrom?: number;
  /** Shown instead of the lines when there are none. */
  empty: React.ReactNode;
};

export function TranscriptPane({
  tools,
  captions,
  gaps,
  speakers,
  live,
  solo = false,
  understoodFrom,
  empty,
}: TranscriptPaneProps) {
  const joinedAfter = useLiveStore((state) => (live ? state.joinedAfter : undefined));
  const mode = usePlayback((state) => state.mode);
  const at = usePlayback((state) => state.at);
  const from = usePlayback((state) => state.from);
  const following = useTranscriptView((state) => state.following);
  const unseen = useTranscriptView((state) => state.unseen);
  const scroller = useRef<HTMLDivElement>(null);

  const shown = useMemo(
    () =>
      mode === "off"
        ? captions
        : captions.filter(
            (caption) => caption.startedAt <= at && (mode === "play" || caption.startedAt >= from),
          ),
    [captions, mode, at, from],
  );
  const entries = useMemo(
    () =>
      mode === "off"
        ? entriesOf(shown, gaps, { joinedAfter, understoodFrom })
        : entriesOf(shown, []),
    [shown, gaps, joinedAfter, understoodFrom, mode],
  );
  const colours = useMemo(() => coloursOf(speakers), [speakers]);
  noteLines(captions.length);
  const pinned = (live && following) || mode !== "off";

  if (captions.length === 0) return empty;

  return (
    <div className="relative flex h-full min-h-0">
      <div
        ref={scroller}
        tabIndex={0}
        role="log"
        aria-label="Transcript"
        aria-live={live && mode === "off" ? "polite" : "off"}
        className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-8 outline-none"
        onScroll={(event) => {
          if (!live || mode !== "off") return;
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          if (scrollHeight - scrollTop - clientHeight < 60) followNewest();
          else if (event.nativeEvent.isTrusted) lookAround();
        }}
      >
        <Tools value={tools}>
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {entries.map((entry) => {
              if (entry.kind === "turn") {
                return (
                  <TurnBlock
                    key={entry.key}
                    turn={entry.turn}
                    colour={colours.get(entry.turn.speaker) ?? 0}
                    solo={solo}
                  />
                );
              }
              if (entry.kind === "joined") {
                return (
                  <Marker key={entry.key} tone="text-ink">
                    You joined here
                  </Marker>
                );
              }
              if (entry.kind === "understood") {
                return (
                  <Marker key={entry.key} tone="text-ink">
                    Understanding from here
                  </Marker>
                );
              }
              if (entry.kind === "silence") {
                return <Marker key={entry.key}>{duration(entry.ms)} of quiet</Marker>;
              }
              const { gap } = entry;
              return (
                <Marker key={entry.key} tone="text-amber">
                  {GAP_TEXT[gap.kind]} at {clockTime(gap.startedAt)}
                  {gap.endedAt && gap.endedAt - gap.startedAt > 1_500
                    ? ` for ${duration(gap.endedAt - gap.startedAt)}`
                    : gap.endedAt === null
                      ? ", still"
                      : ""}
                </Marker>
              );
            })}
          </ol>
        </Tools>
        {live && mode === "off" && <Quiet since={captions.at(-1)!.at} />}
        {/* A new function on every render, so React calls it again and the view stays with each new line. */}
        <div ref={(end) => (pinned ? end?.scrollIntoView({ block: "end" }) : undefined)} />
      </div>

      {captions.length > 90 && mode === "off" && (
        <Minimap captions={captions} colours={colours} scroller={scroller} />
      )}

      {live && !following && mode === "off" && (
        <Button
          size="sm"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 animate-rise"
          onClick={() => {
            followNewest();
            scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
          }}
        >
          <ArrowDownIcon />
          {unseen > 0 ? plural(unseen, "new line") : "Back to now"}
        </Button>
      )}
    </div>
  );
}
