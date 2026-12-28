import {
  AgentModelsIcon,
  LibraryIcon,
  ListChecksIcon,
  PrototypeIcon,
} from "@app/ui/components/icons";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { ActiveTab, useEntrance } from "@app/ui/components/motion";
import { cloneElement, useId, type ReactElement, type ReactNode } from "react";

type Link = ReactElement<Record<string, unknown>>;

export function Workspace({
  active,
  capture,
  library,
  actions,
  prototypes,
  agentModels,
  children,
}: {
  active: "library" | "actions" | "prototypes" | "agentModels";
  capture: ReactNode;
  library: Link;
  actions: Link;
  prototypes: Link;
  agentModels: Link;
  children: ReactNode;
}) {
  const indicator = useId();
  const content = useEntrance("page", active);
  const views = [
    { id: "library", label: "Library", icon: LibraryIcon, link: library },
    { id: "actions", label: "My actions", icon: ListChecksIcon, link: actions },
    { id: "prototypes", label: "Prototypes", icon: PrototypeIcon, link: prototypes },
    { id: "agentModels", label: "Agent models", icon: AgentModelsIcon, link: agentModels },
  ];
  return (
    <ScrollArea className="@container/home h-full" aria-label="Workspace">
      <header className="workspace pt-6 pb-4 sm:pt-8 sm:pb-5">
        <h1 className="font-serif text-2xl leading-tight font-semibold tracking-tight sm:text-[28px]">
          Workspace
        </h1>
      </header>
      <div className="sticky-surface sticky top-0 z-10">
        <div className="workspace flex items-center justify-between gap-2 py-1.5">
          <nav
            aria-label="Workspace views"
            className="grid min-w-0 flex-1 grid-cols-2 gap-1 @2xl/home:flex @2xl/home:flex-wrap"
          >
            {views.map(({ id, label, icon: Icon, link }) =>
              cloneElement(
                link,
                {
                  key: label,
                  className:
                    "relative isolate inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-control px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[status=active]:text-foreground @2xl/home:px-4",
                },
                <>
                  {id === active && <ActiveTab id={indicator} />}
                  <Icon aria-hidden="true" className="hidden size-4 @xl/home:block" />
                  {label}
                </>,
              ),
            )}
          </nav>
          {capture}
        </div>
      </div>
      <div ref={content} className="workspace pt-5 sm:pt-7">
        {children}
      </div>
    </ScrollArea>
  );
}
