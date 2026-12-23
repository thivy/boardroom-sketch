import type { ReactNode } from "react";

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`)/g;

const inline = (text: string): ReactNode[] =>
  text.split(INLINE).map((part, index) => {
    if (part.startsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) {
      return (
        <code key={index} className="rounded bg-secondary px-1 text-[0.92em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });

type Block = {
  kind: "text" | "heading" | "list";
  lines: string[];
  /** The first number of a numbered list, which goes on counting after a paragraph. */
  from?: number;
};

const BULLET = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/;

function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split("\n")) {
    const last = blocks.at(-1);
    const bullet = BULLET.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line.trim()) blocks.push({ kind: "text", lines: [] });
    else if (heading) blocks.push({ kind: "heading", lines: [heading[1]] });
    else if (bullet) {
      if (last?.kind === "list") last.lines.push(bullet[2]);
      else
        blocks.push({
          kind: "list",
          lines: [bullet[2]],
          from: bullet[1] ? Number(bullet[1]) : undefined,
        });
    } else if (last?.kind === "text") last.lines.push(line);
    else blocks.push({ kind: "text", lines: [line] });
  }
  return blocks.filter((block) => block.lines.length > 0);
}

/** The little formatting an answer uses: paragraphs, lists, headings and bold. It never renders HTML. */
export const Prose = ({ text }: { text: string }) => (
  <div className="grid gap-2.5">
    {blocksOf(text).map((block, index) => {
      if (block.kind === "heading") {
        return (
          <h4 key={index} className="pt-1 font-semibold">
            {inline(block.lines[0])}
          </h4>
        );
      }
      if (block.kind === "list") {
        const items = block.lines.map((line, item) => <li key={item}>{inline(line)}</li>);
        return block.from === undefined ? (
          <ul key={index} className="grid list-disc gap-1 pl-5">
            {items}
          </ul>
        ) : (
          <ol key={index} start={block.from} className="grid list-decimal gap-1 pl-5">
            {items}
          </ol>
        );
      }
      return <p key={index}>{inline(block.lines.join(" "))}</p>;
    })}
  </div>
);
