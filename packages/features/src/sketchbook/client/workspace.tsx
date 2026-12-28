import { LibraryIcon, ListChecksIcon, Settings2Icon, ShapesIcon } from "@app/ui/components/icons";
import { cloneElement, type ReactElement, type ReactNode } from "react";

type Link = ReactElement<Record<string, unknown>>;

export function Workspace({
  capture,
  library,
  actions,
  prototypes,
  agentModels,
  children,
}: {
  capture: ReactNode;
  library: Link;
  actions: Link;
  prototypes: Link;
  agentModels: Link;
  children: ReactNode;
}) {
  const views = [
    { label: "Library", icon: LibraryIcon, link: library },
    { label: "My actions", icon: ListChecksIcon, link: actions },
    { label: "Prototypes", icon: ShapesIcon, link: prototypes },
    { label: "Agent models", icon: Settings2Icon, link: agentModels },
  ];
  return (
    <div className="@container/home h-full overflow-y-auto [scrollbar-gutter:stable]">
      <header className="workspace pt-6 pb-4 sm:pt-8 sm:pb-5">
        <h1 className="text-2xl leading-tight font-semibold tracking-[-0.035em] sm:text-[28px]">
          Workspace
        </h1>
      </header>
      <div className="sticky-surface sticky top-0 z-10">
        <div className="workspace flex items-center justify-between gap-2 py-1.5">
          <nav
            aria-label="Workspace views"
            className="grid min-w-0 flex-1 grid-cols-2 gap-1 @2xl/home:flex @2xl/home:flex-wrap"
          >
            {views.map(({ label, icon: Icon, link }) =>
              cloneElement(
                link,
                {
                  key: label,
                  className:
                    "inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-control px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[status=active]:bg-selected data-[status=active]:text-foreground data-[status=active]:shadow-panel @2xl/home:px-4",
                },
                <>
                  <Icon aria-hidden="true" className="hidden size-4 @xl/home:block" />
                  {label}
                </>,
              ),
            )}
          </nav>
          {capture}
        </div>
      </div>
      <div className="workspace pt-5 sm:pt-7">{children}</div>
    </div>
  );
}
