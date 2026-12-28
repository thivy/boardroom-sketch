import { outcomeOf, type GraphNode } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { LoaderCircleIcon, PrototypeIcon } from "@app/ui/components/icons";
import { Panel } from "@app/ui/components/panel";
import { DOING, pocOfIdea } from "@app/features/pocs/client/poc-mark";
import { ScreenOutline } from "@app/features/pocs/client/screen-outline";
import { isWorking, useBuildPoc, usePocActions, usePocs } from "@app/features/pocs/client/use-pocs";
import { openPoc } from "@app/features/pocs/client/viewer-store";

/** What can be done about a prototype from the idea itself: build it, watch it, open it. */
export function PocOffer({
  node,
  occurrenceId,
  recording,
}: {
  node: GraphNode;
  occurrenceId: number;
  recording: boolean;
}) {
  const pocs = usePocs(occurrenceId, recording);
  const { start, pending, error } = useBuildPoc();
  const { act } = usePocActions();
  const poc = pocOfIdea(pocs.data?.pocs, node.rootId);
  const suggested = pocs.data?.suggestions.some(
    (idea) => idea.rootId === node.rootId && idea.verdict !== "no",
  );
  const suitable = (node.type === "proposal" || suggested) && outcomeOf(node.status) !== "dropped";

  if (!poc || poc.state === "cancelled") {
    if (!suitable) return null;
    return (
      <>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            poc
              ? act.mutate({ id: poc.id, action: "retry" })
              : start({ occurrenceId, rootId: node.rootId })
          }
        >
          {pending ? <LoaderCircleIcon className="animate-spin" /> : <PrototypeIcon />}
          Build a POC
        </Button>
        {error && (
          <p role="alert" className="w-full text-[13px] text-red-pencil">
            {error.message}
          </p>
        )}
      </>
    );
  }

  const canOpen = poc.versions.some((version) => version.state === "ready");
  return (
    <Panel className="flex w-full items-center gap-3 p-4">
      <ScreenOutline
        state={isWorking(poc) ? poc.state : canOpen ? "ready" : poc.state}
        className="size-8"
      />
      <div className="min-w-0 flex-1 text-[13px]">
        <p className="truncate font-medium">{poc.title}</p>
        <p role="status" className="text-muted-foreground">
          {poc.moved && poc.state === "ready"
            ? "The idea has moved on"
            : (poc.progress?.doing ?? poc.error ?? DOING[poc.state])}
        </p>
      </div>
      {canOpen && (
        <Button size="sm" onClick={() => openPoc(poc.id)}>
          Open
        </Button>
      )}
      {isWorking(poc) && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => act.mutate({ id: poc.id, action: "cancel" })}
        >
          Cancel
        </Button>
      )}
      {poc.moved && poc.state === "ready" && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => act.mutate({ id: poc.id, action: "update" })}
        >
          Update it
        </Button>
      )}
      {poc.state === "failed" && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => act.mutate({ id: poc.id, action: "retry" })}
        >
          Try again
        </Button>
      )}
    </Panel>
  );
}
