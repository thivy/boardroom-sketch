import { Button, buttonVariants } from "@app/ui/components/button";
import {
  LibraryIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  MicIcon,
  PlayIcon,
  Settings2Icon,
  ShapesIcon,
} from "@app/ui/components/icons";
import { cloneElement, type ReactElement, type ReactNode } from "react";

type Link = ReactElement<Record<string, unknown>>;

export function Workspace({
  record,
  newItem,
  sample,
  library,
  actions,
  prototypes,
  agentModels,
  children,
  onThink,
  opening,
  error,
}: {
  record: Link;
  newItem?: ReactNode;
  sample: Link;
  library: Link;
  actions: Link;
  prototypes: Link;
  agentModels: Link;
  children: ReactNode;
  onThink: () => void;
  opening: boolean;
  error?: string;
}) {
  const views = [
    { label: "Library", icon: LibraryIcon, link: library },
    { label: "My actions", icon: ListChecksIcon, link: actions },
    { label: "Prototypes", icon: ShapesIcon, link: prototypes },
    { label: "Agent models", icon: Settings2Icon, link: agentModels },
  ];
  return (
    <div className="h-full overflow-y-auto [scrollbar-gutter:stable]">
      <header className="bg-card">
        <div className="workspace flex flex-wrap items-center justify-between gap-2 py-3 sm:gap-4 sm:pt-7 sm:pb-5">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight sm:text-[34px]">
            Workspace
          </h1>
          <nav aria-label="Capture" className="flex flex-wrap items-center gap-2">
            {newItem}
            {cloneElement(
              record,
              {
                "data-slot": "button",
                "data-variant": "solid",
                className: buttonVariants(),
              },
              <>
                <span className="me-1 size-2.5 rounded-full bg-[#ee5361] ring-2 ring-[#ee5361]/20" />
                <span>
                  Record<span className="max-sm:sr-only"> a meeting</span>
                </span>
              </>,
            )}
            <Button variant="outline" onClick={onThink} disabled={opening}>
              {opening ? <LoaderCircleIcon className="animate-spin" /> : <MicIcon />} Think aloud
            </Button>
            {cloneElement(
              sample,
              {
                "data-slot": "button",
                className: buttonVariants({
                  variant: "outline",
                  className: "max-sm:size-8 max-sm:p-0",
                }),
                title: "Watch a sample",
              },
              <>
                <PlayIcon />
                <span className="max-sm:sr-only">Watch a sample</span>
              </>,
            )}
          </nav>
          {error && (
            <p role="alert" className="w-full text-destructive">
              {error}
            </p>
          )}
        </div>
      </header>
      <div className="sticky top-0 z-10 border-b bg-card">
        <nav
          aria-label="Workspace views"
          className="workspace flex flex-wrap gap-x-4 pb-0 sm:gap-x-6"
        >
          {views.map(({ label, icon: Icon, link }) =>
            cloneElement(
              link,
              {
                key: label,
                className:
                  "inline-flex shrink-0 items-center gap-2 border-b-2 border-transparent px-0.5 py-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-[status=active]:border-highlight data-[status=active]:text-foreground data-[status=active]:[&_svg]:text-highlight",
              },
              <>
                <Icon aria-hidden="true" className="hidden size-4 sm:block" />
                {label}
              </>,
            ),
          )}
        </nav>
      </div>
      <div className="workspace pt-3 sm:pt-6">{children}</div>
    </div>
  );
}
