import { vars } from "@app/ui/lib/utils";
import type { StickyPaper } from "@app/contracts";

export function StickyFace({ note }: { note: StickyPaper & { text: string } }) {
  const paper = note.paper ?? "#ffe88b";
  const rgb = Number.parseInt(paper.slice(1), 16);
  const light = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114 > 145;
  const lines = note.text.split("\n");
  const columns = Math.max(
    7,
    Math.ceil(Math.sqrt(note.text.length * 1.9)),
    ...note.text.split(/\s+/).map((word) => Math.min(20, word.length)),
  );
  const rows = lines.reduce((n, line) => n + Math.max(1, Math.ceil(line.length / columns)), 0);
  return (
    <span
      className={`${light ? "text-[#20232a]" : "text-white"} bg-(--paper) pointer-events-none relative grid size-full place-items-center overflow-hidden rounded-[1.5%] bg-linear-to-b from-white/15 via-transparent to-black/5 [container-type:size]`}
      style={vars({ "--paper": paper })}
    >
      <span className="absolute inset-x-0 top-0 h-[13%] bg-black/[0.035]" />
      <span
        className="text-(length:--note-size) max-h-[82%] w-[86%] overflow-hidden text-center leading-[1.16] font-semibold tracking-tight whitespace-pre-wrap text-balance wrap-anywhere"
        style={vars({
          "--note-size": `min(${Math.min(14, 135 / columns)}cqw, ${Math.min(17, 67 / rows)}cqh)`,
        })}
      >
        {note.text}
      </span>
    </span>
  );
}
