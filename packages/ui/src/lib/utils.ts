import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { CSSProperties } from "react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Only values unknown at build time travel through React. Tailwind owns the declarations.
export function vars(values: Record<`--${string}`, string | number>): CSSProperties {
  return values;
}
