import type { FlowItem } from "@app/features/shared/flow/flow-model";
import { cn } from "@app/ui/lib/utils";
import { ScreenOutline } from "@app/features/pocs/client/screen-outline";
import { isWorking, useBuildPoc, usePocs, type PocView } from "@app/features/pocs/client/use-pocs";
import { openPoc } from "@app/features/pocs/client/viewer-store";

export const DOING: Record<PocView["state"], string> = {
  queued: "Waiting for the conversation to move on",
  briefing: "Writing down what to build",
  building: "Building it",
  checking: "Checking it",
  testing: "Trying it out",
  repairing: "Fixing something",
  ready: "Ready to try",
  failed: "I couldn't get this one working",
  cancelled: "Stopped",
};

export const pocOfIdea = (pocs: readonly PocView[] | undefined, rootId: string) =>
  pocs?.find((poc) => poc.ideas.includes(rootId));

/**
 * The small screen beside an idea: pencilled while it is being built, inked once it can be opened. An
 * idea that could be shown on a screen has a faint one that builds it.
 */
export function PocMark({
  item,
  occurrenceId,
  recording,
}: {
  item: FlowItem;
  occurrenceId: number;
  recording: boolean;
}) {
  const pocs = usePocs(occurrenceId, recording);
  const { start, pending } = useBuildPoc();
  const poc = pocOfIdea(pocs.data?.pocs, item.rootId);
  const suggestion = pocs.data?.suggestions.find((idea) => idea.rootId === item.rootId);

  if (poc && poc.state !== "cancelled") {
    const canOpen = poc.versions.some((version) => version.state === "ready");
    const label = canOpen
      ? `Open the prototype: ${poc.title}`
      : `${DOING[poc.state]}: ${poc.title}`;
    return (
      <button
        type="button"
        title={canOpen ? poc.title : DOING[poc.state]}
        aria-label={label}
        disabled={!canOpen}
        onClick={(event) => {
          event.stopPropagation();
          openPoc(poc.id);
        }}
        className={cn(
          "ml-1 shrink-0 rounded-lg p-1",
          canOpen && "transition-transform hover:scale-115 hover:bg-secondary",
          poc.ideaOutcome === "dropped" && "opacity-45",
        )}
      >
        <ScreenOutline
          key={String(canOpen)}
          state={canOpen && !isWorking(poc) ? "ready" : poc.state}
        />
      </button>
    );
  }
  if (
    item.type !== "proposal" ||
    item.outcome === "dropped" ||
    suggestion?.verdict !== "possible"
  ) {
    return null;
  }
  return (
    <button
      type="button"
      title={`Build a prototype. ${suggestion.why}`}
      aria-label={`Build a prototype of ${item.title}`}
      disabled={pending}
      onClick={(event) => {
        event.stopPropagation();
        start({ occurrenceId, rootId: item.rootId });
      }}
      className="ml-1 shrink-0 rounded-lg p-1 opacity-60 hover:bg-secondary hover:opacity-100"
    >
      <ScreenOutline state="idea" />
    </button>
  );
}
