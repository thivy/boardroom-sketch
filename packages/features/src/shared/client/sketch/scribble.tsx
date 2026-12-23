import { cn } from "@app/ui/lib/utils";
import { SAMPLES, byHand, streamThrough } from "../../flow/line";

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

/** An underline drawn by hand, under a title. */
export function Underline({
  className,
  seed = "underline",
}: {
  className?: string;
  seed?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 10"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn("h-2 w-full text-ink", className)}
    >
      <path
        d={handPath([2, 6], [198, 4], seed, 2.4)}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * The resting line: a pencil waiting for somebody to speak. `lifted` means the app cannot hear, which
 * has to look different from silence.
 */
export function RestingLine({
  lifted = false,
  className,
}: {
  lifted?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 520 60"
      aria-hidden="true"
      className={cn("w-full max-w-lg", lifted ? "text-amber" : "text-graphite", className)}
    >
      <path
        d={handPath([10, 32], [470, 30], "resting", 3)}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={lifted ? "3 9" : undefined}
        className={cn("origin-center", !lifted && "animate-breathe")}
      />
      <g
        className="transition-transform duration-700"
        style={{
          transform: lifted ? "translate(8px, -14px) rotate(-6deg)" : "none",
          transformOrigin: "470px 30px",
        }}
      >
        <path d="M470 30l5-13 26-22 8 9-25 23z" fill="currentColor" opacity=".9" />
        <path d="M470 30l5-13 9 10z" className="fill-foreground" />
      </g>
    </svg>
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
