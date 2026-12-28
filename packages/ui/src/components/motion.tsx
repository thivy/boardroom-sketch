"use client";

import { motion, useAnimate } from "motion/react";
import { useCallback, useSyncExternalStore } from "react";

const ease = [0.22, 1, 0.36, 1] as const;
const entrances = {
  page: { duration: 0.18, from: "translateY(6px)" },
  fade: { duration: 0.14, from: "none" },
  left: { duration: 0.2, from: "translateX(-12px)" },
  right: { duration: 0.2, from: "translateX(12px)" },
  detail: { duration: 0.15, from: "translateY(3px)" },
};

const preference = () => window.matchMedia?.("(prefers-reduced-motion: reduce)");
const subscribe = (notify: () => void) => {
  const media = preference();
  media?.addEventListener("change", notify);
  return () => media?.removeEventListener("change", notify);
};
const reduced = () => preference()?.matches ?? true;
const server = () => true;

// Animate the existing node when its view changes, without remounting editors or hiding server HTML.
export function useEntrance(kind: keyof typeof entrances, cue: string | number | boolean = true) {
  const [, animate] = useAnimate();
  return useCallback(
    (node: HTMLElement | null) => {
      if (!node || cue === false || reduced() || !node.animate) return;
      const { duration, from } = entrances[kind];
      const animation = animate(
        node,
        { opacity: [0.5, 1], ...(from === "none" ? {} : { transform: [from, "none"] }) },
        { duration, ease },
      );
      // Even a zero translation would leave a containing block for fixed descendants.
      const clear = () => {
        node.style.removeProperty("opacity");
        if (from !== "none") node.style.removeProperty("transform");
      };
      let current = true;
      void animation.finished.then(() => {
        if (current) clear();
      });
      return () => {
        current = false;
        animation.cancel();
        clear();
      };
    },
    [animate, cue, kind],
  );
}

export function ActiveTab({ id }: { id: string }) {
  const still = useSyncExternalStore(subscribe, reduced, server);
  return (
    <motion.span
      aria-hidden="true"
      layoutId={still ? undefined : id}
      transition={{ duration: 0.18, ease }}
      className="pointer-events-none absolute inset-0 -z-10 rounded-control bg-selected shadow-panel"
    />
  );
}

export function MotionCount({ value }: { value: number }) {
  const ref = useEntrance("detail", value);
  return (
    <span ref={ref} className="inline-block tabular-nums">
      {value}
    </span>
  );
}
