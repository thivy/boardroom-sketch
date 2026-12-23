import { cn } from "@app/ui/lib/utils";
import { AudioLinesIcon, PencilLineIcon, PlayIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";

type Link = ReactElement<Record<string, unknown>>;

const Choice = ({
  icon,
  title,
  note,
  main,
}: {
  icon: ReactNode;
  title: string;
  note: string;
  main?: boolean;
}) => (
  <span
    className={cn(
      "flex h-full items-center gap-3.5 rounded-3xl border px-4 py-3.5 text-left transition-colors [&_svg]:size-5 [&_svg]:shrink-0",
      main
        ? "border-transparent bg-primary text-primary-foreground group-hover:bg-primary/90"
        : "bg-card/60 group-hover:bg-card",
    )}
  >
    {icon}
    <span>
      <span className="block leading-tight font-semibold">{title}</span>
      <span className={cn("block text-[13px]", main ? "opacity-80" : "text-muted-foreground")}>
        {note}
      </span>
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
  const className = "group rounded-3xl outline-offset-2";
  return (
    <nav
      aria-label="Begin"
      className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))]"
    >
      {cloneElement(
        record,
        { className },
        <Choice
          main
          icon={<AudioLinesIcon />}
          title="Record a meeting"
          note="From its Teams captions"
        />,
      )}
      <button type="button" disabled={opening} onClick={onThink} className={className}>
        <Choice icon={<PencilLineIcon />} title="Think aloud" note="Talk an idea through, alone" />
      </button>
      {cloneElement(
        sample,
        { className },
        <Choice
          icon={<PlayIcon />}
          title="Watch a sample"
          note="Half a minute, nothing to set up"
        />,
      )}
    </nav>
  );
}
