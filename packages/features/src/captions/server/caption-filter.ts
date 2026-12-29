import { speakerKey, type Caption } from "@app/contracts";

// A source can either supply timestamped segments or update a partially visible line.
export function createCaptionFilter() {
  const lines = new Map<string, { caption: Caption; skip: number; part: number }>();
  const aliases = new Map<string, string>();
  const words = (text: string) => text.trim().split(/\s+/);
  const plain = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  let part = 0;

  function update(caption: Caption, repeat: boolean, withheld: boolean) {
    let id = aliases.get(caption.id) ?? caption.id;
    if (repeat && !lines.has(id)) {
      const text = plain(caption.text);
      const match = [...lines.entries()].slice(-80).find(([, line]) => {
        const previous = plain(line.caption.text);
        return (
          speakerKey(line.caption) === speakerKey(caption) &&
          previous &&
          (text === previous || text.startsWith(`${previous} `) || previous.startsWith(`${text} `))
        );
      });
      if (match) {
        id = match[0];
        aliases.set(caption.id, id);
        if (!withheld && words(caption.text).length <= words(match[1].caption.text).length) return;
      }
    }
    const line = lines.get(id) ?? { caption, skip: 0, part: 0 };
    line.caption = caption;
    if (withheld) line.skip = words(caption.text).length;
    lines.set(id, line);
    if (withheld) return;
    const text = line.skip ? words(caption.text).slice(line.skip).join(" ") : caption.text;
    if (text) return { ...caption, id: line.part ? `${id}~${line.part}` : id, text };
  }

  return {
    update,
    pause() {
      part++;
      for (const line of lines.values()) {
        line.skip = words(line.caption.text).length;
        line.part = part;
      }
    },
  };
}
