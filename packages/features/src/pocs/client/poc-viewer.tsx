import { Button } from "@app/ui/components/button";
import { Panel } from "@app/ui/components/panel";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { Textarea } from "@app/ui/components/textarea";
import { Dialog, DialogContent, DialogTitle } from "@app/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@app/ui/components/dropdown-menu";
import { cn } from "@app/ui/lib/utils";
import {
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
import { createStore } from "@app/features/shared/client/create-store";
import { clockTime, friendlyDay } from "@app/features/shared/client/format";
import { notePath } from "@app/features/pocs/note-idea";
import { EvidenceLink } from "@app/features/pocs/client/note-evidence";
import { DOING } from "@app/features/pocs/client/poc-mark";
import {
  isWorking,
  readyVersions,
  useAllPocs,
  useBehind,
  usePocActions,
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
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-panel bg-white shadow-panel">
      {!resting && (
        <iframe
          key={`${versionId}:${run}`}
          ref={(frame) => (frame ? attachFrame(frame) : undefined)}
          title={title}
          sandbox="allow-scripts"
          src={`/api/pocs/view?version=${versionId}`}
          className={cn(
            "size-full border-0 transition-opacity duration-500",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
      {!loaded && !offline && (
        <div className="bg-background absolute inset-0 grid place-items-center">
          <svg viewBox="0 0 400 250" aria-hidden="true" className="w-1/2 max-w-md text-ink">
            <path
              d="M14 18c90-7 280-6 372-1 5 70 4 150-1 216-120 7-260 6-371 1C9 160 10 90 14 18z"
              pathLength={1}
              strokeDasharray="1"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              className="animate-[draw_900ms_cubic-bezier(0.4,0.1,0.3,1)_both]"
            />
          </svg>
          <span className="sr-only" role="status">
            Opening {title}
          </span>
        </div>
      )}
      {(offline || stuck) && (
        <div
          role="alert"
          className={cn(
            "absolute inset-x-0 z-10 flex items-center justify-center gap-3 p-4",
            offline && !loaded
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
  return (
    <div className="grid gap-3">
      <h3 className="font-ink text-xl font-medium text-ink">Versions</h3>
      <ol className="grid gap-1.5">
        {readyVersions(poc).map((version) => (
          <li key={version.id}>
            <button
              type="button"
              aria-current={version.id === current}
              onClick={() => showVersion(version.id)}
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
  pressed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  pressed?: boolean;
  onClick: () => void;
}) => (
  <Button
    variant={pressed ? "secondary" : "ghost"}
    size="sm"
    aria-pressed={pressed}
    title={label}
    onClick={onClick}
  >
    {icon}
    <span className="max-xl:sr-only">{label}</span>
  </Button>
);

const PANELS: { id: ViewerPanel; label: string; icon: ReactNode }[] = [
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
  const panel = useViewer((state) => state.panel);
  const panelEntrance = useEntrance("right", panel);
  const presenting = useViewer((state) => state.presenting);
  const pointing = useViewer((state) => state.pointing);
  const run = useViewer((state) => state.run);
  const all = useAllPocs(pocId !== undefined);
  const { act } = usePocActions();

  const poc = all.data?.pocs.find((item) => item.id === pocId);
  const versions = poc ? readyVersions(poc) : [];
  const version = versions.find((item) => item.id === versionId) ?? versions[0];
  const others =
    all.data?.pocs.filter(
      (item) =>
        item.id !== pocId &&
        item.occurrenceId === poc?.occurrenceId &&
        readyVersions(item).length > 0,
    ) ?? [];
  const beside = others.find((item) => item.id === besideId);
  const open = poc !== undefined && version !== undefined;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closePoc()}>
      <DialogContent
        bare
        className={cn(
          "flex flex-col overflow-hidden bg-background",
          presenting ? "inset-0" : "inset-2 rounded-panel shadow-float sm:inset-4",
        )}
        ref={(element: HTMLElement | null) => {
          stage = element;
          if (!element) return;
          document.addEventListener("fullscreenchange", noticeFullscreen);
          return () => document.removeEventListener("fullscreenchange", noticeFullscreen);
        }}
      >
        {open && (
          <>
            <header
              className={cn(
                "flex shrink-0 flex-wrap items-center gap-2 px-4 py-3",
                presenting && "sr-only focus-within:not-sr-only focus-within:flex",
              )}
            >
              <div className="mr-auto min-w-0 flex-1 max-md:basis-full">
                <DialogTitle className="truncate font-serif text-base font-semibold tracking-tight">
                  {poc.title}
                </DialogTitle>
                <p className="truncate text-[13px] text-muted-foreground">
                  {poc.ideaOutcome === "dropped" ? "The idea was dropped later. " : ""}
                  {isWorking(poc)
                    ? `${poc.progress?.doing ?? DOING[poc.state]}. This version stays until it is ready.`
                    : (poc.error ?? poc.why)}
                </p>
              </div>
              <Button size="sm" onClick={() => present(stage)}>
                <PresentationIcon /> Present
              </Button>
              {PANELS.map(({ id, label, icon }) => (
                <Tool
                  key={id}
                  icon={icon}
                  label={id === "behind" && version.pins.length ? "Why this change?" : label}
                  pressed={panel === id}
                  onClick={() => togglePanel(id)}
                />
              ))}
              <Tool
                icon={<MessageCircleQuestionIcon />}
                label="Who asked for this?"
                pressed={pointing}
                onClick={() => setPointing(!pointing)}
              />
              {others.length > 0 && !beside && (
                <DropdownMenu onAction={(value) => compareWith(Number(value))}>
                  <DropdownMenuTrigger
                    render={
                      <Button variant="ghost" size="sm" title="Compare">
                        <Columns2Icon /> <span className="max-xl:sr-only">Compare</span>
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="end">
                    {others.map((item) => (
                      <DropdownMenuItem key={item.id} value={String(item.id)}>
                        {item.title}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                title="Download it as one file"
                aria-label="Download it as one file"
                render={
                  <a href={`/api/pocs/download?id=${poc.id}&version=${version.id}`} download="" />
                }
              >
                <DownloadIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                title="Restart"
                aria-label="Restart"
                onClick={restart}
              >
                <RotateCcwIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                title="Close"
                aria-label="Close"
                onClick={closePoc}
              >
                <XIcon />
              </Button>
            </header>

            {poc.moved && poc.state === "ready" && !presenting && (
              <p className="mx-4 mb-2 flex items-center gap-3 rounded-2xl bg-secondary px-4 py-2 text-sm">
                The idea has moved on. Update it?
                <Button
                  size="xs"
                  disabled={act.isPending}
                  onClick={() => act.mutate({ id: poc.id, action: "update" })}
                >
                  Update it
                </Button>
              </p>
            )}

            <div className={cn("relative flex min-h-0 flex-1 gap-3", !presenting && "p-3")}>
              <Stage versionId={version.id} title={poc.title} run={run} />
              {beside && !presenting && <Beside poc={beside} />}
              {panel && !presenting && (
                <Panel
                  render={<aside />}
                  ref={panelEntrance}
                  className="w-80 max-w-full shrink-0 overflow-hidden max-md:absolute max-md:inset-y-3 max-md:right-3 max-md:z-10"
                >
                  <ScrollArea
                    className="h-full"
                    contentClassName="p-5"
                    aria-label="Prototype details"
                  >
                    {panel === "change" && <ChangePanel poc={poc} />}
                    {panel === "versions" && <VersionsPanel poc={poc} current={version.id} />}
                    {panel === "behind" && <BehindPanel poc={poc} versionId={version.id} />}
                  </ScrollArea>
                </Panel>
              )}
              {pointing && <AskedFor poc={poc} versionId={version.id} />}
              {presenting && poc.occurrenceId !== null && (
                <Wishes poc={poc} listening={recording.includes(poc.occurrenceId)} />
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
