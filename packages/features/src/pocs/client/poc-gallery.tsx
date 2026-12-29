import { useMemo, type ReactElement } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@app/ui/components/alert-dialog";
import { Button } from "@app/ui/components/button";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { cn } from "@app/ui/lib/utils";
import { Trash2Icon, XIcon } from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { IdeaCard, ReviewChanges } from "@app/features/pocs/client/idea-cards";
import { friendlyDay } from "@app/features/shared/client/format";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { LinkButton } from "@app/features/shared/client/link-button";
import { notePath } from "@app/features/pocs/note-idea";
import { DOING } from "@app/features/pocs/client/poc-mark";
import { ScreenOutline } from "@app/features/pocs/client/screen-outline";
import {
  canOpenPoc,
  isWorking,
  readyVersions,
  useAllPocs,
  usePocActions,
  usePocs,
  type PocView,
} from "@app/features/pocs/client/use-pocs";
import { openCurrentPoc, openPoc, useViewer } from "@app/features/pocs/client/viewer-store";

/** A prototype as it is right now, running but small. Opening it is one click. */
function PocCard({
  poc,
  meeting,
}: {
  poc: PocView;
  /** Where it came from, when it is shown away from its meeting. */
  meeting?: ReactElement<Record<string, unknown>>;
}) {
  const { act, remove } = usePocActions();
  const [version] = readyVersions(poc);
  const working = isWorking(poc);
  const canOpen = canOpenPoc(poc);
  // Locked frames share a process, so a small copy that hangs would also hang the one being looked at.
  const viewing = useViewer((state) => state.pocId !== undefined || state.resting);
  const hung = useViewer((state) => version !== undefined && state.hung.has(version.id));
  return (
    <article
      aria-label={poc.title}
      className={cn(
        "group grid min-w-0 content-start gap-3",
        poc.ideaOutcome === "dropped" && "opacity-55",
      )}
    >
      <Button
        variant="bare"
        size="auto"
        disabled={!canOpen}
        aria-label={canOpen ? `Open ${poc.title}` : `${poc.title}: ${DOING[poc.state]}`}
        onClick={() => openCurrentPoc(poc)}
        className={cn(
          "relative block aspect-[16/10] w-full overflow-hidden rounded-panel text-left shadow-panel transition-transform duration-200",
          version ? "bg-white" : "bg-well",
          canOpen && "motion-safe:hover:-translate-y-0.5",
        )}
      >
        {version && !hung && viewing ? null : version && !hung ? (
          <iframe
            title=""
            aria-hidden="true"
            tabIndex={-1}
            loading="lazy"
            sandbox="allow-scripts"
            src={`/api/pocs/view?version=${version.id}`}
            className="pointer-events-none h-[400%] w-[400%] origin-top-left scale-25 border-0"
          />
        ) : (
          <span className="grid h-full place-content-center justify-items-center gap-3">
            <ScreenOutline state={poc.state} className="size-16" />
            {working && !version && <span className="text-sm font-medium">View build</span>}
          </span>
        )}
        {working && version && (
          <span className="absolute inset-x-0 bottom-0 bg-popover/90 px-3 py-2 text-[13px] text-popover-foreground backdrop-blur-md">
            A new version is on its way
          </span>
        )}
      </Button>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 text-[15px] leading-snug font-semibold tracking-tight wrap-anywhere">
            {poc.title}
            {version && (
              <span className="ms-2 text-xs text-muted-foreground"> v{version.version}</span>
            )}
          </h3>
          <p role={working ? "status" : undefined} className="text-[13px] text-muted-foreground">
            {working
              ? (poc.progress?.doing ?? DOING[poc.state])
              : poc.state === "failed" || poc.state === "cancelled"
                ? (poc.error ?? DOING[poc.state])
                : poc.moved
                  ? "New details since this build"
                  : poc.why}
          </p>
          {meeting}
        </div>
        {working ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => act.mutate({ id: poc.id, action: "cancel" })}
          >
            Cancel
          </Button>
        ) : poc.state === "failed" || poc.state === "cancelled" ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => act.mutate({ id: poc.id, action: "retry" })}
          >
            Try again
          </Button>
        ) : null}
        {!working && (
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Delete ${poc.title}`}
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2Icon />
                </Button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this prototype?</AlertDialogTitle>
                <AlertDialogDescription>
                  Every version of “{poc.title}” goes. The original sources stay.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep it</AlertDialogCancel>
                <AlertDialogAction action={() => remove.mutateAsync(poc.id)}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {(act.error || remove.error || (version && poc.error)) && (
        <p role="alert" className="text-xs text-destructive">
          {act.error?.message ?? remove.error?.message ?? poc.error}
        </p>
      )}
    </article>
  );
}

function reveal(element: HTMLDivElement | null) {
  if (!element) return;
  element.scrollIntoView({ block: "nearest" });
  element.focus({ preventScroll: true });
}

export function MeetingPocs({
  occurrenceId,
  recording,
  onClose,
}: {
  occurrenceId: number;
  recording: boolean;
  onClose: () => void;
}) {
  const list = usePocs(occurrenceId, recording, true);
  const view = useMemo(() => createStore<{ tab?: string; focus?: string }>({}), []);
  const selected = view.useStore((s) => s.tab);
  const focus = view.useStore((s) => s.focus);
  const pocs = list.data?.pocs ?? [];
  const ideas = list.data?.ideas ?? [];
  const tab =
    selected ?? (pocs.length && !ideas.some((idea) => !idea.pocId) ? "prototypes" : "ideas");
  const showPrototype = (id: number) => view.set({ tab: "prototypes", focus: String(id) });
  return (
    <section aria-label="Prototypes" className="grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
      <header className="flex items-start justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Prototypes</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </header>
      <SegmentedControl
        aria-label="Prototype view"
        value={tab}
        onValueChange={(tab) => tab && view.set({ tab, focus: undefined })}
      >
        <SegmentedControlItem className="flex-1" value="ideas">
          Ideas · {ideas.length}
        </SegmentedControlItem>
        <SegmentedControlItem className="flex-1" value="prototypes">
          Prototypes · {pocs.length}
        </SegmentedControlItem>
      </SegmentedControl>
      {list.error && (
        <p role="alert" className="text-sm text-destructive">
          {list.error.message}
        </p>
      )}
      {list.isPending ? (
        <p role="status">Loading ideas…</p>
      ) : tab === "ideas" ? (
        <>
          {!ideas.length && (
            <p className="text-sm text-muted-foreground">
              {list.data?.capturing
                ? "Ideas appear here as the conversation develops. Nothing builds until you choose Build prototype."
                : "Automatic idea capture is off in Account and preferences."}
            </p>
          )}
          {ideas.map((idea) => (
            <div key={idea.rootId} tabIndex={-1} ref={focus === idea.rootId ? reveal : undefined}>
              <ErrorBoundary label="Idea">
                <IdeaCard
                  idea={idea}
                  occurrenceId={occurrenceId}
                  related={ideas.find((i) => i.rootId === idea.related)}
                  showPrototype={showPrototype}
                />
              </ErrorBoundary>
            </div>
          ))}
        </>
      ) : (
        <>
          {!pocs.length && (
            <p className="text-sm text-muted-foreground">
              Choose Build prototype on an idea to start the first version.
            </p>
          )}
          {pocs.map((poc) => {
            const idea = ideas.find((item) => item.pocId === poc.id);
            return (
              <div
                key={poc.id}
                tabIndex={-1}
                ref={focus === String(poc.id) ? reveal : undefined}
                className="grid min-w-0 gap-2"
              >
                <ErrorBoundary label="Prototype">
                  <PocCard poc={poc} />
                  {idea && (
                    <>
                      <Button
                        variant="link"
                        size="xs"
                        className="w-fit px-0"
                        onClick={() => view.set({ tab: "ideas", focus: idea.rootId })}
                      >
                        View source idea
                      </Button>
                      <ReviewChanges idea={idea} poc={poc} defaultOpen={focus === String(poc.id)} />
                    </>
                  )}
                </ErrorBoundary>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

/** What was built from a meeting, small enough to sit beside its summary. */
export function PocShelf({ occurrenceId }: { occurrenceId: number }) {
  const list = usePocs(occurrenceId, false);
  const pocs = list.data?.pocs.filter((poc) => poc.state !== "cancelled") ?? [];
  if (pocs.length === 0) return null;
  return (
    <section className="grid content-start gap-2.5">
      <h3 className="text-[13px] font-semibold">Prototypes</h3>
      <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
        {pocs.slice(0, 2).map((poc) => (
          <ErrorBoundary key={poc.id} label="Prototype">
            <PocCard poc={poc} />
          </ErrorBoundary>
        ))}
      </div>
    </section>
  );
}

function Origin({
  poc,
  openMeeting,
}: {
  poc: PocView;
  openMeeting: (id: number) => ReactElement<Record<string, unknown>>;
}) {
  const version = readyVersions(poc)[0];
  const pin = version?.pins.at(-1) ?? poc.draft?.pins[0];
  return (
    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
      {poc.occurrenceId !== null && (
        <LinkButton
          link={openMeeting(poc.occurrenceId)}
          variant="link"
          size="xs"
          className="-ml-2.5 text-muted-foreground"
        >
          From {friendlyDay(poc.createdAt).toLowerCase()}
        </LinkButton>
      )}
      {pin &&
        (version ? (
          <Button
            variant="link"
            size="xs"
            className="-ml-2.5"
            onClick={() => openPoc(poc.id, version.id, "behind")}
          >
            Why this change? · Visual note
          </Button>
        ) : (
          <a className="self-center hover:underline" href={notePath(pin.noteId, pin.pinId)}>
            From a visual note
          </a>
        ))}
    </div>
  );
}

export function PocGallery({
  openMeeting,
}: {
  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
}) {
  const all = useAllPocs();
  const pocs = all.data?.pocs.filter((poc) => poc.state !== "cancelled") ?? [];
  if (all.isPending) return null;
  if (pocs.length === 0) {
    return (
      <div className="grid justify-items-center gap-4 py-24 text-center">
        <ScreenOutline state="idea" className="size-16 text-highlight" />
        <p className="text-xl font-semibold tracking-tight">No prototypes yet</p>
        <p className="max-w-md text-sm text-muted-foreground">
          Open Prototypes in a meeting or thought. Under Ideas, choose <b>Build prototype</b>.
        </p>
      </div>
    );
  }
  return (
    <ul className="grid gap-x-6 gap-y-8 [grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
      {pocs.map((poc) => (
        <li key={poc.id}>
          <ErrorBoundary label="Prototype">
            <PocCard poc={poc} meeting={<Origin poc={poc} openMeeting={openMeeting} />} />
          </ErrorBoundary>
        </li>
      ))}
    </ul>
  );
}
