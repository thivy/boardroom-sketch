import type { Poc, PocReference } from "@app/contracts";
import { isWorking } from "@app/features/pocs/client/use-pocs";
import { createStore } from "@app/features/shared/client/create-store";

export type ViewerPanel = "brief" | "change" | "versions" | "behind";
export type Wish = PocReference & { key: string; text: string; speaker: string };

const viewer = createStore(
  {
    pocId: undefined as number | undefined,
    /** An earlier version somebody chose; the newest otherwise. */
    versionId: undefined as number | undefined,
    /** Another prototype beside it, to compare two ideas. */
    besideId: undefined as number | undefined,
    panel: undefined as ViewerPanel | undefined,
    presenting: false,
    /** Goes up with every restart, which loads the page again. */
    run: 0,
    loaded: false,
    /** No frame is shown for a moment, until the process of one that hung is gone. */
    resting: false,
    /** Versions that hung while somebody had them open. Their small copies are not run. */
    hung: new Set<number>() as ReadonlySet<number>,
    offline: false,
    stuck: false,
    pointing: false,
    pointed: undefined as { ref: string | null; picked: boolean } | undefined,
    /** What people asked for while it was on screen, and which of it somebody chose. */
    wishes: [] as Wish[],
    chosen: new Set<string>() as ReadonlySet<string>,
    listOpen: false,
    /** Only what is said after this is read. */
    since: 0,
  },
  {
    whileUsed: () => {
      const timer = setInterval(checkPulse, PULSE_MS);
      return () => clearInterval(timer);
    },
  },
);

const PULSE_MS = 2_500;
/** A page that has not said it works by now probably never will. */
const LOAD_MS = 12_000;
/**
 * The browser puts the next frame in the process of one that hung while that still exists. That can take
 * about twelve seconds, so this pause is not always enough and a second restart may be needed.
 */
const REST_MS = 3_500;
let frame: HTMLIFrameElement | undefined;
let answered = true;
/** When each frame was first seen. React hands the same one over again on every render. */
const openedAt = new WeakMap<HTMLIFrameElement, number>();

export const useViewer = viewer.useStore;

type FrameMessage = {
  from?: string;
  kind?: string;
  message?: string;
  ref?: string | null;
  picked?: boolean;
  found?: boolean;
  signIn?: boolean;
  guest?: boolean;
  problems?: string[];
  dead?: string[];
  empty?: boolean;
};

export const tellFrame = (target: HTMLIFrameElement | undefined, kind: string, detail = {}) =>
  target?.contentWindow?.postMessage({ to: "boardroom-poc", kind, ...detail }, "*");

/** Hears one locked frame, and only that one. Returns what to undo. */
export function hearFrame(target: HTMLIFrameElement, hear: (message: FrameMessage) => void) {
  const listen = (event: MessageEvent) => {
    if (event.source !== target.contentWindow) return;
    const data = event.data as FrameMessage | null;
    if (data?.from === "boardroom-poc") hear(data);
  };
  window.addEventListener("message", listen);
  return () => window.removeEventListener("message", listen);
}

function noticeHung() {
  const version = Number(new URL(frame!.src).searchParams.get("version"));
  viewer.set((state) => ({ stuck: true, hung: new Set([...state.hung, version]) }));
}

/** Leaves the frame out until a process that hangs has gone. A page that works needs no wait. */
function rest() {
  if (!viewer.get().stuck) return;
  viewer.set({ resting: true });
  setTimeout(() => viewer.set({ resting: false }), REST_MS);
}

/** A page that stops answering is stuck. Restart and Close are the app's own, so they always work. */
function checkPulse() {
  if (!frame) return;
  const { loaded, offline, stuck } = viewer.get();
  if (!loaded) {
    const waited = Date.now() - (openedAt.get(frame) ?? Date.now());
    if (waited > LOAD_MS && !offline && !stuck) noticeHung();
    return;
  }
  if (!answered && !stuck) noticeHung();
  answered = false;
  tellFrame(frame, "ping");
}

export function attachFrame(target: HTMLIFrameElement) {
  frame = target;
  if (!openedAt.has(target)) {
    openedAt.set(target, Date.now());
    answered = true;
    viewer.set(FRESH);
  }
  const stop = hearFrame(target, (message) => {
    switch (message.kind) {
      case "ready":
        viewer.set({ loaded: true, stuck: false });
        if (viewer.get().pointing) tellFrame(target, "pointing", { on: true });
        break;
      case "pong":
        answered = true;
        if (viewer.get().stuck) viewer.set({ stuck: false });
        break;
      case "error":
        if (message.message?.startsWith("Could not load")) viewer.set({ offline: true });
        break;
      case "point":
        viewer.set({ pointed: { ref: message.ref ?? null, picked: message.picked === true } });
        break;
      case "escape":
        if (viewer.get().pointing) setPointing(false);
        else if (viewer.get().presenting) stopPresenting();
        else closePoc();
        break;
    }
  });
  return () => {
    stop();
    if (frame === target) frame = undefined;
  };
}

const FRESH = {
  loaded: false,
  offline: false,
  stuck: false,
  pointing: false,
  pointed: undefined,
} as const;

export const openPoc = (pocId: number, versionId?: number, panel?: ViewerPanel) =>
  viewer.set({
    ...FRESH,
    pocId,
    versionId,
    besideId: undefined,
    panel,
    presenting: false,
    wishes: [],
    chosen: new Set(),
    listOpen: false,
    since: Date.now(),
  });

export const openCurrentPoc = (poc: Poc) =>
  openPoc(poc.id, undefined, isWorking(poc) ? "brief" : undefined);

export function closePoc() {
  if (document.fullscreenElement) void document.exitFullscreen();
  rest();
  viewer.set({ ...FRESH, pocId: undefined, versionId: undefined, presenting: false });
}

export function showVersion(versionId: number | undefined, current: number, latest: number) {
  // Switching between the build brief and the latest saved brief can keep the same frame.
  if ((versionId ?? latest) === current) {
    viewer.set({ versionId });
    return;
  }
  rest();
  viewer.set({ ...FRESH, versionId });
}
export const compareWith = (besideId: number | undefined) => viewer.set({ besideId });
export function restart() {
  rest();
  viewer.set((state) => ({ ...FRESH, run: state.run + 1 }));
}

export const togglePanel = (panel: ViewerPanel) =>
  viewer.set((state) => ({ panel: state.panel === panel ? undefined : panel }));

export function setPointing(on: boolean) {
  viewer.set({ pointing: on, pointed: undefined });
  tellFrame(frame, "pointing", { on });
}

/** Fills the screen and hides everything else about the meeting. It listens from here on, not before. */
export function present(stage: HTMLElement | null) {
  setPointing(false);
  viewer.set({
    presenting: true,
    panel: undefined,
    since: Date.now(),
    wishes: [],
    chosen: new Set(),
  });
  // The bar shows itself while something in it has focus, and it has to be out of the way now.
  stage?.focus();
  void stage?.requestFullscreen?.().catch(() => {});
}

export function stopPresenting() {
  if (document.fullscreenElement) void document.exitFullscreen();
  viewer.set({ presenting: false });
}

/** The browser leaves full screen by itself on Escape. */
export const noticeFullscreen = () => {
  if (!document.fullscreenElement && viewer.get().presenting) viewer.set({ presenting: false });
};

export function addWishes(found: Omit<Wish, "key">[], heard: number) {
  viewer.set((state) => {
    const known = new Set(state.wishes.map((wish) => wish.text.toLowerCase()));
    const fresh = found
      .filter((wish) => !known.has(wish.text.toLowerCase()))
      .map((wish) => ({ ...wish, key: `${wish.sessionId}:${wish.captionId}:${wish.text}` }));
    return { wishes: [...state.wishes, ...fresh], since: Math.max(state.since, heard) };
  });
}

export const chooseWish = (key: string, on: boolean) =>
  viewer.set((state) => {
    const chosen = new Set(state.chosen);
    if (on) chosen.add(key);
    else chosen.delete(key);
    return { chosen };
  });

export const toggleWishes = () => viewer.set((state) => ({ listOpen: !state.listOpen }));

export const forgetWishes = (keys: ReadonlySet<string>) =>
  viewer.set((state) => ({
    wishes: state.wishes.filter((wish) => !keys.has(wish.key)),
    chosen: new Set(),
  }));

export const viewerState = viewer.get;
