import { useSyncExternalStore } from "react";
import { PALETTES, type Palette } from "@app/features/shared/flow/palette";

export type Theme = "dark" | "light";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === "light" ? "light" : "dark";

export const useTheme = () => useSyncExternalStore(subscribe, currentTheme, (): Theme => "dark");

export const usePalette = (): Palette => PALETTES[useTheme()];

/** People who asked their computer for less motion get states that change at once. */
export const prefersStill = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A speaker's coloured pencil, for text and marks in the page. */
export const pencilVar = (colour: number) =>
  colour < 0 ? "var(--graphite)" : `var(--pencil-${colour % 8})`;
