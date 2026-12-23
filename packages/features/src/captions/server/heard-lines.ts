import { speakerKey, type Caption } from "@app/contracts";

/** Teams keeps fewer recent lines than this on screen, so a line that comes back is one of these. */
const REMEMBERED = 80;

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** Case and punctuation change as Teams tidies a line, so lines are compared without them. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const sameLine = (a: string, b: string) =>
  a !== "" && b !== "" && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `));

/** One line as Teams shows it, and how much of it may be kept. */
type Line = {
  root: string;
  who: string;
  text: string;
  /** Words in it when it was last seen. */
  total: number;
  /** Words at its start that were said when nobody agreed to keep them. */
  skip: number;
  /** The id its kept words are saved under. */
  id: string;
  removed: boolean;
};

/**
 * Decides which words of a caption may be kept. Teams reports whole lines, and rewrites them, so a line
 * that began before Start or during a pause has to be cut where recording begins again. It also
 * recognises a line that Teams gives a second time under a new id, after a reload or a lost connection.
 */
export function createHeardLines() {
  const lines = new Map<string, Line>();
  /** Ids given to lines the source repeated, and the line each one is. */
  const aliases = new Map<string, string>();
  let matched = new Set<string>();
  let part = 0;

  /** The line a caption is, and whether it was only just recognised as a repeat. */
  function find(caption: Caption, mayRepeat: boolean): { line: Line; repeat: boolean } {
    const known = lines.get(aliases.get(caption.id) ?? caption.id);
    if (known) return { line: known, repeat: false };

    if (mayRepeat) {
      const who = speakerKey(caption);
      const text = plain(caption.text);
      const same = [...lines.values()]
        .slice(-REMEMBERED)
        .find((line) => line.who === who && !matched.has(line.root) && sameLine(line.text, text));
      if (same) {
        matched.add(same.root);
        aliases.set(caption.id, same.root);
        return { line: same, repeat: true };
      }
    }
    const line: Line = {
      root: caption.id,
      who: speakerKey(caption),
      text: "",
      total: 0,
      skip: 0,
      id: caption.id,
      removed: false,
    };
    lines.set(line.root, line);
    matched.add(line.root);
    return { line, repeat: false };
  }

  function see(line: Line, caption: Caption) {
    line.who = speakerKey(caption);
    line.text = plain(caption.text);
    line.total = words(caption.text).length;
  }

  return {
    /** The source is starting over: each line it gives next may be one it gave before. */
    startOver() {
      matched = new Set();
    },

    /** From here on nothing is kept until `accept` is asked again: what a line gains now is lost for good. */
    pause() {
      part++;
      for (const line of lines.values()) {
        line.skip = line.total;
        line.id = `${line.root}~${part}`;
      }
    },

    /** These words were said when nobody agreed to keep them. */
    withhold(caption: Caption, mayRepeat = false) {
      const { line } = find(caption, mayRepeat);
      see(line, caption);
      line.skip = line.total;
    },

    /** A saved line was removed by a person, along with whatever it still gains. */
    remove(savedId: string) {
      for (const line of lines.values()) {
        if (line.id === savedId || line.root === savedId) line.removed = true;
      }
    },

    /** The caption to save, or undefined when there is nothing new in it that may be kept. */
    accept(caption: Caption, mayRepeat = false): Caption | undefined {
      const { line, repeat } = find(caption, mayRepeat);
      if (repeat && words(caption.text).length <= line.total) return undefined;
      see(line, caption);
      if (line.removed) return undefined;
      if (line.skip === 0) return { ...caption, id: line.id };
      const text = words(caption.text).slice(line.skip).join(" ");
      return text ? { ...caption, id: line.id, text } : undefined;
    },
  };
}

export type HeardLines = ReturnType<typeof createHeardLines>;
