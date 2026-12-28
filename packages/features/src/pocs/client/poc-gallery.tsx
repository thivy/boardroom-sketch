import type { PocSuggestion } from "@app/contracts";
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
import { cn } from "@app/ui/lib/utils";
import { Trash2Icon, XIcon } from "@app/ui/components/icons";
import type { ReactElement } from "react";
import { friendlyDay } from "@app/features/shared/client/format";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";
import { LinkButton } from "@app/features/shared/client/link-button";
import { notePath } from "@app/features/pocs/note-idea";
import { DOING } from "@app/features/pocs/client/poc-mark";
import { ScreenOutline } from "@app/features/pocs/client/screen-outline";
import {
  isWorking,
  readyVersions,
  useAllPocs,
  useBuildPoc,
  usePocActions,
  usePocs,
  type PocView,
} from "@app/features/pocs/client/use-pocs";
import { openPoc, togglePanel, useViewer } from "@app/features/pocs/client/viewer-store";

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
        disabled={!version}
        aria-label={version ? `Open ${poc.title}` : `${poc.title}: ${DOING[poc.state]}`}
        onClick={() => openPoc(poc.id)}
        className={cn(
          "relative block aspect-[16/10] w-full overflow-hidden rounded-xl border border-border text-left transition-transform duration-300",
          version
            ? "bg-white motion-safe:hover:-translate-y-1"
            : "border-dashed border-graphite/50",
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
            <ScreenOutline state={poc.state} className="h-16 w-20" />
          </span>
        )}
        {working && version && (
          <span className="absolute inset-x-0 bottom-0 bg-popover/92 px-3 py-1.5 text-[12.5px] text-popover-foreground">
            A new version is on its way
          </span>
        )}
      </Button>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 text-[15px] leading-snug font-semibold tracking-tight wrap-anywhere">
            {poc.title}
          </h3>
          <p role={working ? "status" : undefined} className="text-[13px] text-muted-foreground">
            {working
              ? (poc.progress?.doing ?? DOING[poc.state])
              : poc.state === "failed" || poc.state === "cancelled"
                ? (poc.error ?? DOING[poc.state])
                : poc.moved
                  ? "The idea has moved on since."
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
        ) : (
          poc.moved && (
            <Button
              size="xs"
              variant="outline"
              onClick={() => act.mutate({ id: poc.id, action: "update" })}
            >
              Update it
            </Button>
          )
        )}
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
    </article>
  );
}

/** The prototypes of one meeting, and the ideas that could still become one. */
export function MeetingPocs({
  occurrenceId,
  recording,
  titleOf,
  onClose,
}: {
  occurrenceId: number;
  recording: boolean;
  /** The idea's words, which belong to the graph. */
  titleOf: (rootId: string) => string | undefined;
  onClose: () => void;
}) {
  const list = usePocs(occurrenceId, recording);
  const { start, pending, error } = useBuildPoc();
  const pocs = list.data?.pocs ?? [];
  const built = new Set(pocs.flatMap((poc) => poc.ideas));
  const ideas = (list.data?.suggestions ?? []).flatMap((idea: PocSuggestion) => {
    const title = titleOf(idea.rootId);
    return idea.verdict !== "no" && title && !built.has(idea.rootId) ? [{ ...idea, title }] : [];
  });
  const automatic = list.data?.automatic;
  return (
    <section
      aria-label="Prototypes"
      className="grid animate-slide-in grid-cols-[minmax(0,1fr)] gap-6 p-5"
    >
      <header className="flex items-start justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Prototypes</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </header>
      {pocs.length === 0 && ideas.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nothing here yet, and most meetings are like that. When somebody has an idea you could
          show on a screen, open it and choose <b>Build a POC</b>.
        </p>
      )}
      {pocs.map((poc) => (
        <ErrorBoundary key={poc.id} label="Prototype">
          <PocCard poc={poc} />
        </ErrorBoundary>
      ))}
      {ideas.length > 0 && (
        <div className="grid gap-2 border-t pt-4">
          <h3 className="text-[13px] font-semibold">Could be shown on a screen</h3>
          {ideas.map((idea) => (
            <div
              key={idea.rootId}
              className="grid gap-1.5 rounded-2xl px-2.5 py-2 hover:bg-secondary/50"
            >
              <p className="text-sm font-semibold">{idea.title}</p>
              <p className="text-[13px] text-muted-foreground">{idea.why}</p>
              <Button
                size="sm"
                variant="outline"
                className="w-fit"
                disabled={pending}
                onClick={() => start({ occurrenceId, rootId: idea.rootId })}
              >
                <ScreenOutline state="idea" /> Build a POC
              </Button>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-red-pencil">
          {error.message}
        </p>
      )}
      {automatic?.on && recording && automatic.built >= automatic.limit && (
        <p className="text-[13px] text-muted-foreground">
          {automatic.limit} were built by themselves, which is the most for one meeting. The button
          works for the rest.
        </p>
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
            onClick={() => {
              openPoc(poc.id, version.id);
              togglePanel("behind");
            }}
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
        <ScreenOutline state="idea" className="h-16 w-20 text-highlight" />
        <p className="text-xl font-semibold tracking-tight">No prototypes yet</p>
        <p className="max-w-md text-sm text-muted-foreground">
          When somebody says “what if you could drag it to another day?”, the app can build that
          while people are still talking. Open a meeting idea and choose <b>Build a POC</b>, or
          choose <b>Try in prototype</b> on a visual note.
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
