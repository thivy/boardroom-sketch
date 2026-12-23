import { Button } from "@app/ui/components/button";
import { cn } from "@app/ui/lib/utils";
import { ArrowUpRightIcon, AudioLinesIcon, LightbulbIcon, PlayIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";

type Link = ReactElement<Record<string, unknown>>;

const Choice = ({
  icon,
  title,
  note,
  tone,
}: {
  icon: ReactNode;
  title: string;
  note: string;
  tone: string;
}) => (
  <span className="flex h-full w-full items-center gap-3 px-4 py-4 text-left sm:flex-col sm:items-start sm:gap-4 sm:p-5">
    <span className="flex shrink-0 items-center justify-between sm:w-full">
      <span
        className={cn(
          "grid size-10 place-items-center rounded-xl shadow-control transition-transform duration-200 ease-spring motion-safe:group-hover:scale-105 [&_svg]:size-5",
          tone,
        )}
      >
        {icon}
      </span>
      <ArrowUpRightIcon className="hidden size-4 text-muted-foreground transition-transform sm:block motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
    </span>
    <span className="grid gap-1">
      <span className="text-[15px] font-semibold tracking-tight">{title}</span>
      <span className="text-xs font-normal text-muted-foreground">{note}</span>
    </span>
  </span>
);

/** The three ways to begin. Recording is the main one; the others need nothing at all. */
export function Begin({
  record,
  sample,
  onThink,
  opening,
}: {
  record: Link;
  sample: Link;
  /** Opens a page for one person's thoughts. */
  onThink: () => void;
  opening: boolean;
}) {
  const className =
    "panel-surface lift group block w-full rounded-panel border-0 text-sm whitespace-normal outline-offset-2";
  return (
    <nav aria-label="Begin" className="grid gap-4 sm:grid-cols-3">
      {cloneElement(
        record,
        { className },
        <Choice
          tone="bg-primary text-primary-foreground"
          icon={<AudioLinesIcon />}
          title="Record a meeting"
          note="Capture Teams captions"
        />,
      )}
      <Button variant="bare" size="auto" disabled={opening} onClick={onThink} className={className}>
        <Choice
          tone="bg-amber-200 text-amber-950"
          icon={<LightbulbIcon className="size-5" />}
          title="Think aloud"
          note="Explore an idea on your own"
        />
      </Button>
      {cloneElement(
        sample,
        { className },
        <Choice
          icon={<PlayIcon />}
          tone="bg-emerald-200 text-emerald-950"
          title="Watch a sample"
          note="See a 30-second meeting"
        />,
      )}
    </nav>
  );
}
