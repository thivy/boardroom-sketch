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
    paper: "#efeff3",
    ink: "#23232c",
    red: "#b62f44",
    graphite: "#61616f",
    rule: "#d2d2dc",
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
    paper: "#1e1e21",
    ink: "#f5f5fa",
    red: "#ff9998",
    graphite: "#b8b8c2",
    rule: "#49494f",
    pencils: [
      "#76dec2",
      "#ffda76",
      "#f1a3ca",
      "#bfe28d",
      "#82c6ff",
      "#ffb794",
      "#b3acff",
      "#85e6aa",
    ],
  },
};

/** Whose pencil is which: the order people first spoke in. Somebody Teams could not name gets plain graphite. */
export const coloursOf = (speakers: readonly { key: string; name: string }[]) =>
  new Map(speakers.map(({ key, name }, index) => [key, name ? index : -1]));

export const pencilOf = (palette: Palette, colour: number) =>
  colour < 0 ? palette.graphite : palette.pencils[colour % palette.pencils.length];
