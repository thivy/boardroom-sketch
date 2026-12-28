import { cn } from "@app/ui/lib/utils";
import { AudioLinesIcon, MicOffIcon } from "@app/ui/components/icons";
import { SAMPLES, byHand, streamThrough } from "@app/features/shared/flow/line";

/** A line as an SVG path, for the small drawings that sit in the page. */
export function handPath(from: [number, number], to: [number, number], key: string, wobble = 1.6) {
  const line = byHand(
    streamThrough([
      { x: from[0], y: from[1] },
      { x: to[0], y: to[1] },
    ]),
    key,
    wobble,
  );
  const points = Array.from(
    { length: SAMPLES / 3 },
    (_, index) => `${line[index * 6].toFixed(1)} ${line[index * 6 + 1].toFixed(1)}`,
  );
  return `M${points.join("L")}L${to[0]} ${to[1]}`;
}

export function RestingLine({
  lifted = false,
  className,
}: {
  lifted?: boolean;
  className?: string;
}) {
  const Icon = lifted ? MicOffIcon : AudioLinesIcon;
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-10", lifted ? "text-amber" : "animate-breathe text-highlight", className)}
    />
  );
}

/** Two people scratching over each other, small enough to sit beside a word. */
export const Scratch = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 26 18"
    aria-hidden="true"
    className={cn("h-3.5 w-5 text-red-pencil", className)}
  >
    <path
      d="M2 4l6 11 3-12 5 12 3-12 5 11M2 14L7 3l4 12 4-12 4 12 5-11"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
