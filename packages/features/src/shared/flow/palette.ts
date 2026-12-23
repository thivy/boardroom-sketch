/** The colours things are drawn with. The page's own colours are in packages/ui/src/styles.css and match these. */
export type Palette = {
  paper: string;
  ink: string;
  red: string;
  graphite: string;
  /** Faint construction lines. */
  rule: string;
  /** One coloured pencil a speaker. */
  pencils: readonly string[];
};

export const PALETTES: Record<"light" | "dark", Palette> = {
  light: {
    paper: "#f6f1e5",
    ink: "#1c2b63",
    red: "#c0381f",
    graphite: "#6b665c",
    rule: "#d8cfbb",
    pencils: [
      "#2f7f7a",
      "#a86f12",
      "#8a4a86",
      "#5a7a2a",
      "#33719e",
      "#8a5a34",
      "#655aa8",
      "#3b8558",
    ],
  },
  dark: {
    paper: "#15171e",
    ink: "#dfe6ff",
    red: "#ff7a5c",
    graphite: "#a6a297",
    rule: "#343844",
    pencils: [
      "#6cc4bd",
      "#e0ac54",
      "#d091cc",
      "#a5c46c",
      "#7dbbe8",
      "#d3a27a",
      "#b0a6f0",
      "#7fd09c",
    ],
  },
};

/** Whose pencil is which: the order people first spoke in. Somebody Teams could not name gets plain graphite. */
export const coloursOf = (speakers: readonly { key: string; name: string }[]) =>
  new Map(speakers.map(({ key, name }, index) => [key, name ? index : -1]));

export const pencilOf = (palette: Palette, colour: number) =>
  colour < 0 ? palette.graphite : palette.pencils[colour % palette.pencils.length];
