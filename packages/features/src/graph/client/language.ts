const COMMON = new Set(
  "the a an and or but so to of in on for with is are was were be it that this i you we they he she not do have has will can if at as what".split(
    " ",
  ),
);
const ENOUGH_WORDS = 60;

/** Decisions are only recognised by their wording in English, so another language deserves a note. */
export function looksEnglish(lines: readonly { text: string }[]): boolean {
  const words = lines.slice(-60).flatMap((line) => line.text.toLowerCase().match(/\p{L}+/gu) ?? []);
  if (words.length < ENOUGH_WORDS) return true;
  return words.filter((word) => COMMON.has(word)).length / words.length > 0.16;
}
