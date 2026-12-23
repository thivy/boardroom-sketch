import { speakerKey, type OccurrenceCaption } from "@app/contracts";
import { memo, type RefObject } from "react";
import { pencilVar } from "../../shared/client/theme";

const BUCKETS = 160;

/** The whole meeting as a strip of coloured ticks, for finding a way around a long one. */
export const Minimap = memo(function Minimap({
  captions,
  colours,
  scroller,
}: {
  captions: readonly OccurrenceCaption[];
  colours: ReadonlyMap<string, number>;
  scroller: RefObject<HTMLDivElement | null>;
}) {
  const size = Math.max(1, Math.ceil(captions.length / BUCKETS));
  const ticks = Array.from({ length: Math.ceil(captions.length / size) }, (_, index) => {
    const group = captions.slice(index * size, (index + 1) * size);
    const words = group.reduce((sum, caption) => sum + caption.text.length, 0) / group.length;
    return {
      colour: colours.get(speakerKey(group[0])) ?? 0,
      width: Math.min(1, 0.25 + words / 90),
    };
  });
  const jump = (y: number, height: number) => {
    const element = scroller.current;
    if (element)
      element.scrollTo({ top: (y / height) * element.scrollHeight - element.clientHeight / 2 });
  };

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      className="w-5 shrink-0 cursor-pointer py-3 opacity-60 hover:opacity-100"
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        if (event.buttons !== 1) return;
        const box = event.currentTarget.getBoundingClientRect();
        jump(event.clientY - box.top, box.height);
      }}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        jump(event.clientY - box.top, box.height);
      }}
    >
      <svg viewBox={`0 0 14 ${ticks.length}`} preserveAspectRatio="none" className="size-full">
        {ticks.map((tick, index) => (
          <rect
            key={index}
            x="0"
            y={index + 0.15}
            width={tick.width * 14}
            height="0.7"
            style={{ fill: pencilVar(tick.colour) }}
          />
        ))}
      </svg>
    </button>
  );
});
