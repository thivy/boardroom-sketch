import type { Outcome } from "@app/contracts";
import { createStore } from "@app/features/shared/client/create-store";

/**
 * What the parts of a meeting's page have in common: what is selected, and what each line came to mean.
 * The transcript and the graph are separate features; they meet here so a line darkens in both at once.
 */
const focus = createStore({
  /** The item whose words are open. */
  nodeId: undefined as string | undefined,
  /** A topic, speaker or kind of item whose path is lit. */
  path: undefined as { kind: "speaker" | "topic" | "type"; id: string } | undefined,
  /** `captionKey`s behind whatever is selected. */
  lines: new Set<string>() as ReadonlySet<string>,
  /** What each understood line led to, by `captionKey`. */
  meaning: new Map<string, Outcome>() as ReadonlyMap<string, Outcome>,
  /** The lines behind each item. */
  linesOf: new Map<string, ReadonlySet<string>>() as ReadonlyMap<string, ReadonlySet<string>>,
  /** A line to bring into view. `nonce` lets the same line be asked for twice. */
  goTo: undefined as { line: string; nonce: number } | undefined,
  /** When somebody last sounded as if they were wrapping up. */
  wrappingUpAt: undefined as number | undefined,
});

export const useMeetingFocus = focus.useStore;

const NOTHING: ReadonlySet<string> = new Set();

export const focusNode = (nodeId: string | undefined, lines?: ReadonlySet<string>) =>
  focus.set((state) => ({
    nodeId,
    lines: lines ?? state.linesOf.get(nodeId ?? "") ?? NOTHING,
    path: undefined,
  }));

export const focusPath = (
  path: { kind: "speaker" | "topic" | "type"; id: string } | undefined,
  lines: ReadonlySet<string> = NOTHING,
) => focus.set({ path, lines, nodeId: undefined });

export const clearFocus = () => focus.set({ nodeId: undefined, path: undefined, lines: NOTHING });

/** Told by the graph whenever it changes. An item can be selected before its lines are known. */
export function setMeaning(
  meaning: ReadonlyMap<string, Outcome>,
  linesOf: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const { meaning: before, nodeId } = focus.get();
  const same =
    before.size === meaning.size &&
    [...meaning].every(([line, value]) => before.get(line) === value);
  focus.set({
    linesOf,
    ...(!same && { meaning }),
    ...(nodeId && { lines: linesOf.get(nodeId) ?? NOTHING }),
  });
}

export const goToLine = (line: string) =>
  focus.set((state) => ({ goTo: { line, nonce: (state.goTo?.nonce ?? 0) + 1 } }));

// The originating meeting unmounts before the destination subscribes to its own focus state.
const destination = createStore(
  {
    target: undefined as
      { occurrenceId: number; nodeId?: string; line?: string; visual?: boolean } | undefined,
  },
  { onUnused: () => {} },
);

export const useDestination = destination.useStore;

export function requestDestination(occurrenceId: number, nodeId?: string, line?: string) {
  destination.set({ target: { occurrenceId, nodeId, line } });
}

export function returnToNotes(occurrenceId: number) {
  destination.set({ target: { occurrenceId, visual: true } });
}

export function arrive(occurrenceId: number) {
  const { target } = destination.get();
  if (!target || target.occurrenceId !== occurrenceId) return;
  destination.reset();
  clearFocus();
  if (target.nodeId) focusNode(target.nodeId);
  if (target.line) goToLine(target.line);
}

export const noticeWrapUp = (at: number) => focus.set({ wrappingUpAt: at });

/** Phrases that mean a meeting is ending. English only; the list can always be opened by hand. */
const WRAP_UP =
  /\b(?:let'?s (?:wrap (?:this |it |things )?up|leave it there|call it)|(?:to )?wrap(?:ping)? (?:this |it |things )?up|before we (?:go|finish|wrap|drop|leave)|(?:we'?re|we are) (?:almost |nearly )?(?:out of|at) time|that'?s (?:all|it) (?:from me|for today)|any(?:thing else| other business)|last (?:thing|few minutes)|thanks,? everyone)\b/i;

export const soundsLikeWrappingUp = (text: string) => WRAP_UP.test(text);
