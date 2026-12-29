import type { PocVersion } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Panel } from "@app/ui/components/panel";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { Textarea } from "@app/ui/components/textarea";
import { IconTooltip } from "@app/ui/components/tooltip";
import { Dialog, DialogContent, DialogTitle } from "@app/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@app/ui/components/dropdown-menu";
import { cn } from "@app/ui/lib/utils";
import {
  BriefIcon,
  Columns2Icon,
  DownloadIcon,
  HistoryIcon,
  LoaderCircleIcon,
  MessageCircleQuestionIcon,
  PencilRulerIcon,
  PresentationIcon,
  QuoteIcon,
  RotateCcwIcon,
  XIcon,
} from "@app/ui/components/icons";
import type { ReactNode } from "react";
import { AppHeader } from "@app/features/app-header";
import { desktop } from "@app/features/shared/client/desktop";
import { createStore } from "@app/features/shared/client/create-store";
import { clockTime, friendlyDay } from "@app/features/shared/client/format";
import { notePath } from "@app/features/pocs/note-idea";
import { EvidenceLink } from "@app/features/pocs/client/note-evidence";
import { DOING } from "@app/features/pocs/client/poc-mark";
import { ReviewChanges } from "@app/features/pocs/client/idea-cards";
import {
  isWorking,
  readyVersions,
  useAllPocs,
  useBehind,
  usePocActions,
  usePocs,
  type PocView,
} from "@app/features/pocs/client/use-pocs";
import {
  attachFrame,
  closePoc,
  compareWith,
  noticeFullscreen,
  present,
  restart,
  setPointing,
  showVersion,
  togglePanel,
  useViewer,
  type ViewerPanel,
} from "@app/features/pocs/client/viewer-store";
import { Wishes } from "@app/features/pocs/client/wishes";

const draft = createStore({ text: "" });

/** The prototype itself, in a frame that can reach nothing: not this app, its data or the network. */
function Stage({ versionId, title, run }: { versionId: number; title: string; run: number }) {
  const loaded = useViewer((state) => state.loaded);
  const offline = useViewer((state) => state.offline);
  const stuck = useViewer((state) => state.stuck);
  const resting = useViewer((state) => state.resting);
  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-panel bg-background shadow-panel">
      {!resting && (
        <iframe
          key={`${versionId}:${run}`}
          ref={(frame) => (frame ? attachFrame(frame) : undefined)}
          title={title}
          sandbox="allow-scripts"
          src={`/api/pocs/view?version=${versionId}`}
          className={cn(
            "size-full border-0 bg-white motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-settle",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
      {!loaded && !offline && !stuck && (
        <p role="status" className="absolute inset-0 grid place-content-center">
          <LoaderCircleIcon className="size-6 text-graphite motion-safe:animate-spin" />
          <span className="sr-only">Opening {title}</span>
        </p>
      )}
      {(offline || stuck) && (
        <div
          role="alert"
          className={cn(
            "absolute inset-x-0 z-10 flex items-center justify-center gap-3 p-4",
            !loaded
              ? "bg-background inset-y-0 flex-col text-center"
              : "floating-surface bottom-0 m-4",
          )}
        >
          <p className={offline && !loaded ? "font-pencil text-3xl" : "text-sm"}>
            {offline ? "This needs the internet to load" : "It has stopped answering"}
          </p>
          <Button size="sm" onClick={restart}>
            <RotateCcwIcon /> Restart
          </Button>
        </div>
      )}
    </div>
  );
}

/** Another idea beside it. It is only looked at, so nothing in it is followed. */
const Beside = ({ poc }: { poc: PocView }) => {
  const [version] = readyVersions(poc);
  return version ? (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <p className="flex items-center justify-between px-1 text-[13px] font-medium">
        <span className="truncate">{poc.title}</span>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => compareWith(undefined)}
        >
          Put away
        </button>
      </p>
      <iframe
        title={poc.title}
        sandbox="allow-scripts"
        src={`/api/pocs/view?version=${version.id}`}
        className="min-h-0 w-full flex-1 rounded-panel border-0 bg-white shadow-panel"
      />
    </div>
  ) : null;
};

/** The words behind the part somebody is pointing at. */
function AskedFor({ poc, versionId }: { poc: PocView; versionId: number }) {
  const pointed = useViewer((state) => state.pointed);
  const behind = useBehind(poc.id, versionId);
  const pin = behind.data?.pins.find((item) => item.ref === pointed?.ref);
  const quote = pointed?.ref
    ? behind.data?.quotes.find((item) => item.ref === pointed.ref)
    : undefined;
  return (
    <div
      role="status"
      className="floating-surface pointer-events-none absolute inset-x-0 bottom-6 z-20 mx-auto w-fit max-w-xl animate-rise px-6 py-4 text-center"
    >
      {!pointed ? (
        <p className="font-pencil text-2xl leading-tight">Point at any part of it</p>
      ) : pin ? (
        <p className="text-sm">{pin.label ?? "The source pin is gone."}</p>
      ) : quote ? (
        <>
          <p className="text-[13px] text-muted-foreground">
            {quote.speaker || "Somebody"} asked for this at {clockTime(quote.saidAt)}
          </p>
          <p className="font-ink text-xl leading-snug text-ink">“{quote.text}”</p>
        </>
      ) : (
        <p className="font-pencil text-2xl leading-tight">
          Nobody asked for this part. It was assumed.
        </p>
      )}
    </div>
  );
}

function BuildStage({ poc }: { poc: PocView }) {
  const { act } = usePocActions();
  const working = isWorking(poc);
  return (
    <div className="grid min-h-0 min-w-0 flex-1 place-content-center justify-items-center gap-3 rounded-panel bg-well p-5 text-center">
      {working && <LoaderCircleIcon className="size-6 text-graphite motion-safe:animate-spin" />}
      <p role="status" className="text-sm font-medium">
        {poc.error ?? poc.progress?.doing ?? DOING[poc.state]}
      </p>
      {working ? (
        <p className="max-w-xs text-[13px] text-muted-foreground">
          The preview will open here once it passes its checks.
        </p>
      ) : (
        <Button
          size="sm"
          disabled={act.isPending}
          onClick={() => act.mutate({ id: poc.id, action: "retry" })}
        >
          Try again
        </Button>
      )}
      {act.error && (
        <p role="alert" className="text-sm text-destructive">
          {act.error.message}
        </p>
      )}
    </div>
  );
}

function BriefPanel({ poc, version }: { poc: PocView; version?: PocVersion }) {
  const pending = !version && isWorking(poc);
  const brief = pending
    ? (poc.progress?.brief ??
      poc.versions.find((item) => item.state === "testing")?.brief ??
      (!poc.versions.length ? poc.draft?.brief : undefined))
    : version?.brief;
  return (
    <div className="grid min-w-0 gap-5 text-[13px] leading-relaxed wrap-anywhere">
      <div className="grid gap-1">
        <p className="section-label">
          Prototype brief
          {version ? ` · Version ${version.version}` : pending ? " · In progress" : ""}
        </p>
        <h3 className="font-ink text-xl font-medium leading-snug text-ink">
          {brief?.title ?? poc.title}
        </h3>
        {pending && (
          <p role="status" className="text-muted-foreground md:hidden">
            {poc.progress?.doing ?? DOING[poc.state]}
          </p>
        )}
      </div>
      {brief ? (
        <>
          {brief.audience && (
            <div className="grid gap-1">
              <h4 className="font-semibold">Who it is for</h4>
              <p>{brief.audience}</p>
            </div>
          )}
          <div className="grid gap-1">
            <h4 className="font-semibold">What people can do</h4>
            <ul className="grid list-disc gap-1 pl-4">
              {brief.does.map((action) => (
                <li key={action}>{action}</li>
              ))}
            </ul>
          </div>
          <div className="grid gap-1">
            <h4 className="font-semibold">Main screen</h4>
            <p>{brief.mainScreen}</p>
          </div>
          {brief.look && (
            <div className="grid gap-1">
              <h4 className="font-semibold">Look and feel</h4>
              <p>{brief.look}</p>
            </div>
          )}
          {brief.unchanged && (
            <div className="grid gap-1">
              <h4 className="font-semibold">Leave unchanged</h4>
              <p>{brief.unchanged}</p>
            </div>
          )}
          {brief.assumptions.length > 0 && (
            <div className="grid gap-1">
              <h4 className="font-semibold">Assumptions</h4>
              <ul className="grid list-disc gap-1 pl-4">
                {brief.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : pending ? (
        <p role="status" className="text-muted-foreground">
          The brief will appear here as soon as it’s ready.
        </p>
      ) : (
        <p className="text-muted-foreground">No brief was saved for this version.</p>
      )}
    </div>
  );
}

function ChangePanel({ poc }: { poc: PocView }) {
  const text = draft.useStore((state) => state.text);
  const { act } = usePocActions();
  const busy = isWorking(poc) || act.isPending;
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() || busy) return;
        act.mutate(
          { id: poc.id, action: "change", request: text.trim() },
          { onSuccess: () => draft.set({ text: "" }) },
        );
      }}
    >
      <h3 className="font-ink text-xl font-medium text-ink">Change it</h3>
      <Textarea
        aria-label="What should change?"
        value={text}
        rows={4}
        maxLength={1000}
        placeholder="Make it work for two warehouses"
        onValueChange={(text) => draft.set({ text })}
        className="px-3.5 py-2.5 leading-relaxed"
      />
      <Button type="submit" className="w-fit" disabled={!text.trim() || busy}>
        {busy && <LoaderCircleIcon className="animate-spin" />}
        Make a new version
      </Button>
      <p className="text-[13px] text-muted-foreground">
        This version stays here until the new one works.
      </p>
      {act.isError && (
        <p role="alert" className="text-[13px] text-red-pencil">
          {act.error.message}
        </p>
      )}
    </form>
  );
}

function VersionsPanel({ poc, current }: { poc: PocView; current: number }) {
  const versions = readyVersions(poc);
  const select = (id?: number) => showVersion(id, current, versions[0].id);
  return (
    <div className="grid gap-3">
      <h3 className="font-ink text-xl font-medium text-ink">Versions</h3>
      {isWorking(poc) && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            select();
            togglePanel("brief");
          }}
        >
          View build brief
        </Button>
      )}
      <ol className="grid gap-1.5">
        {versions.map((version) => (
          <li key={version.id}>
            <button
              type="button"
              aria-current={version.id === current}
              onClick={() => select(version.id)}
              className="w-full rounded-control px-3 py-2.5 text-left transition-colors hover:bg-secondary aria-[current=true]:bg-control-hover"
            >
              <span className="block text-[13px] font-medium">Version {version.version}</span>
              <span className="block text-xs text-muted-foreground wrap-anywhere">
                Build demo · {version.model ?? "Model not recorded"}
              </span>
              <span className="block text-[13px] text-muted-foreground">
                {version.request ?? "The first one"}
              </span>
              <span className="block text-xs text-muted-foreground">
                {friendlyDay(version.createdAt)}, {clockTime(version.createdAt)}
                {version.durationMs
                  ? ` · written in ${Math.round(version.durationMs / 1000)} s`
                  : ""}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function BehindPanel({ poc, versionId }: { poc: PocView; versionId: number }) {
  const behind = useBehind(poc.id, versionId);
  const quotes = [
    ...new Map(
      behind.data?.quotes.map((quote) => [`${quote.sessionId}:${quote.captionId}`, quote]),
    ).values(),
  ];
  const brief = behind.data?.brief;
  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h3 className="font-ink text-xl font-medium text-ink">Behind this</h3>
        <p className="text-[13px] text-muted-foreground">{poc.why}</p>
        {!!behind.data?.pins.length && (
          <div className="grid gap-2 text-sm">
            <h4 className="font-semibold">Why this change?</h4>
            <p>{brief?.does.join(" ")}</p>
            {brief?.unchanged && <p>Leave unchanged: {brief.unchanged}</p>}
            {behind.data.pins.map((pin) => (
              <div key={pin.ref} className="grid gap-1">
                {pin.label && (
                  <a className="text-highlight underline" href={notePath(pin.noteId, pin.pinId)}>
                    {pin.label}
                  </a>
                )}
                {pin.evidence.map((target) => (
                  <EvidenceLink key={JSON.stringify(target)} target={target} />
                ))}
                {pin.lost && (
                  <p className="text-muted-foreground">
                    Source removed or unlinked. Check this change.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-2.5">
        {quotes.map((quote) => (
          <blockquote
            key={`${quote.sessionId}:${quote.captionId}`}
            className="grid gap-2 rounded-xl bg-well p-4"
          >
            <p className="font-ink text-[16px] leading-snug">“{quote.text}”</p>
            <footer className="text-xs text-muted-foreground">
              {quote.speaker || "Somebody"} at {clockTime(quote.saidAt)}
            </footer>
          </blockquote>
        ))}
      </div>
      {brief && (
        <>
          <div className="grid gap-1 text-[13px]">
            <h4 className="font-semibold">Who it is for</h4>
            <p>{brief.audience}</p>
          </div>
          {brief.assumptions.length > 0 && (
            <div className="grid gap-1 text-[13px]">
              <h4 className="font-semibold">Assumed, because nobody said</h4>
              <ul className="font-pencil grid gap-1 text-[19px] leading-tight">
                {brief.assumptions.map((guess) => (
                  <li key={guess}>{guess}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const Tool = ({
  icon,
  label,
  count = 0,
  disabled,
  pressed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
}) => (
  <IconTooltip label={count ? `${label} · Review changes (${count})` : label}>
    <Button
      variant={pressed ? "secondary" : "ghost"}
      size="icon"
      className="relative"
      disabled={disabled}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {icon}
      {count > 0 && (
        <span className="absolute -top-1 -right-0.5 rounded-md bg-primary px-1 text-[10px] leading-4 font-medium text-primary-foreground tabular-nums">
          {count}
        </span>
      )}
    </Button>
  </IconTooltip>
);

const PANELS: { id: ViewerPanel; label: string; icon: ReactNode }[] = [
  { id: "brief", label: "Brief", icon: <BriefIcon /> },
  { id: "change", label: "Change it", icon: <PencilRulerIcon /> },
  { id: "versions", label: "Versions", icon: <HistoryIcon /> },
  { id: "behind", label: "Behind this", icon: <QuoteIcon /> },
];

let stage: HTMLElement | null = null;

/** Opens over the meeting and closes back to exactly where the person was. */
export function PocViewer({
  recording,
}: {
  /** Meetings that are being recorded, whose words can become the next version. */
  recording: readonly number[];
}) {
  const pocId = useViewer((state) => state.pocId);
  const versionId = useViewer((state) => state.versionId);
  const besideId = useViewer((state) => state.besideId);
  const selectedPanel = useViewer((state) => state.panel);
  const presenting = useViewer((state) => state.presenting);
  const pointing = useViewer((state) => state.pointing);
  const run = useViewer((state) => state.run);
  const all = useAllPocs(pocId !== undefined);

  const poc = all.data?.pocs.find((item) => item.id === pocId);
  const versions = poc ? readyVersions(poc) : [];
  const version = versions.find((item) => item.id === versionId) ?? versions[0];
  const working = poc !== undefined && isWorking(poc);
  const panel = version || working ? selectedPanel : undefined;
  const panelEntrance = useEntrance("right", panel);
  const others =
    all.data?.pocs.filter(
      (item) =>
        item.id !== pocId &&
        item.occurrenceId === poc?.occurrenceId &&
        readyVersions(item).length > 0,
    ) ?? [];
  const beside = others.find((item) => item.id === besideId);
  const open = poc !== undefined;
  const inWindow = !!desktop();
  const source = usePocs(
    open && !presenting && poc.ideas.length ? (poc.occurrenceId ?? undefined) : undefined,
    false,
    true,
  );
  const idea = source.data?.ideas.find((item) => item.pocId === pocId);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closePoc()}>
      <DialogContent
        bare
        className={cn(
          "flex flex-col overflow-hidden bg-sidebar",
          inWindow || presenting ? "inset-0" : "inset-2 rounded-panel shadow-float sm:inset-4",
        )}
      >
        {open && (
          <>
            {inWindow && <div aria-hidden="true" className="window-titlebar" />}
            {/* Only the pane enters fullscreen. The dialog itself is an open popover. */}
            <div
              tabIndex={-1}
              ref={(element) => {
                stage = element;
                if (!element) return;
                document.addEventListener("fullscreenchange", noticeFullscreen);
                return () => document.removeEventListener("fullscreenchange", noticeFullscreen);
              }}
              className={cn(
                "flex min-h-0 flex-1 flex-col outline-none",
                presenting ? "bg-background" : "workspace-pane",
                inWindow && !presenting && "mx-2 mb-2",
              )}
            >
              <div className={presenting ? "sr-only focus-within:not-sr-only" : "shrink-0"}>
                <AppHeader
                  title={
                    <div className="min-w-0">
                      <DialogTitle className="truncate text-sm font-normal">
                        {poc.title}
                      </DialogTitle>
                      <p className="truncate text-xs text-muted-foreground">
                        {poc.ideaOutcome === "dropped" ? "The idea was dropped later. " : ""}
                        {working && version
                          ? `${poc.progress?.doing ?? DOING[poc.state]}. Showing version ${version.version} until the new one is ready.`
                          : (poc.error ?? poc.why)}
                      </p>
                    </div>
                  }
                >
                  <div className="flex min-w-0 flex-wrap items-center sm:gap-1 max-sm:[&_[data-slot=button]]:size-[clamp(1.5rem,8vw,1.75rem)]">
                    <IconTooltip label="Present">
                      <Button size="icon" disabled={!version} onClick={() => present(stage)}>
                        <PresentationIcon />
                      </Button>
                    </IconTooltip>
                    {PANELS.map(({ id, label, icon }) => (
                      <Tool
                        key={id}
                        icon={icon}
                        count={id === "change" ? idea?.changes.length : undefined}
                        label={id === "behind" && version?.pins.length ? "Why this change?" : label}
                        disabled={version ? id === "change" && working : id !== "brief" || !working}
                        pressed={panel === id}
                        onClick={() => togglePanel(id)}
                      />
                    ))}
                    <Tool
                      icon={<MessageCircleQuestionIcon />}
                      label="Who asked for this?"
                      disabled={!version}
                      pressed={pointing}
                      onClick={() => setPointing(!pointing)}
                    />
                    {others.length > 0 && !beside && (
                      <DropdownMenu onAction={(value) => compareWith(Number(value))}>
                        <IconTooltip label="Compare">
                          <DropdownMenuTrigger
                            disabled={!version}
                            render={
                              <Button variant="ghost" size="icon">
                                <Columns2Icon />
                              </Button>
                            }
                          />
                        </IconTooltip>
                        <DropdownMenuContent align="end">
                          {others.map((item) => (
                            <DropdownMenuItem key={item.id} value={String(item.id)}>
                              {item.title}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    <IconTooltip label="Download it as one file">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={!version}
                        render={
                          version ? (
                            <a
                              href={`/api/pocs/download?id=${poc.id}&version=${version.id}`}
                              download=""
                            />
                          ) : undefined
                        }
                      >
                        <DownloadIcon />
                      </Button>
                    </IconTooltip>
                    <Tool
                      icon={<RotateCcwIcon />}
                      label="Restart"
                      disabled={!version}
                      onClick={restart}
                    />
                    <Tool icon={<XIcon />} label="Close" onClick={closePoc} />
                  </div>
                </AppHeader>
              </div>

              <div className={cn("relative flex min-h-0 flex-1 gap-3", !presenting && "p-3")}>
                {version ? (
                  <Stage versionId={version.id} title={poc.title} run={run} />
                ) : (
                  <BuildStage poc={poc} />
                )}
                {version && beside && !presenting && <Beside poc={beside} />}
                {panel && !presenting && (
                  <Panel
                    render={<aside />}
                    ref={panelEntrance}
                    className="w-80 max-w-full shrink-0 overflow-hidden max-md:absolute max-md:inset-y-3 max-md:right-3 max-md:z-10 max-md:max-w-[calc(100%-1.5rem)]"
                  >
                    <ScrollArea
                      key={panel}
                      className="h-full"
                      contentClassName="p-5"
                      aria-label="Prototype details"
                    >
                      {panel === "brief" && (
                        <BriefPanel
                          poc={poc}
                          version={working && versionId === undefined ? undefined : version}
                        />
                      )}
                      {panel === "change" && version && (
                        <div className="grid min-w-0 gap-5">
                          {source.error ? (
                            <p role="alert" className="text-sm text-destructive">
                              {source.error.message}
                            </p>
                          ) : (
                            idea && <ReviewChanges key={poc.id} idea={idea} poc={poc} defaultOpen />
                          )}
                          <ChangePanel poc={poc} />
                        </div>
                      )}
                      {panel === "versions" && version && (
                        <VersionsPanel poc={poc} current={version.id} />
                      )}
                      {panel === "behind" && version && (
                        <BehindPanel poc={poc} versionId={version.id} />
                      )}
                    </ScrollArea>
                  </Panel>
                )}
                {version && pointing && <AskedFor poc={poc} versionId={version.id} />}
                {presenting && poc.occurrenceId !== null && (
                  <Wishes poc={poc} listening={recording.includes(poc.occurrenceId)} />
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
