export type SpeechEvent =
  { type: "ready" | "partial" | "final" | "error"; text: string } | { type: "unclear" | "end" };

export type SpeechInput = {
  stop(): void;
  abort(): void;
};

export type MicrophoneDevice = { id: string; label: string };

export type DesktopApi = {
  dictation?: {
    microphones(): Promise<MicrophoneDevice[]>;
    start(callback: (event: SpeechEvent) => void, deviceId?: string): SpeechInput;
  };
  window: {
    /** Brings the app's own window to the front, from the strip that stays above Teams. */
    show(): Promise<void>;
  };
  /** The slim window that stays above Teams while a meeting is recorded. */
  strip: { hide(): Promise<void> };
  updates: {
    check(): Promise<{ version: string } | null>;
    install(): Promise<void>;
    onProgress(callback: (progress: { percent: number }) => void): () => void;
  };
};

declare global {
  interface Window {
    boardroomSketch?: DesktopApi;
  }
}

export function desktop() {
  return typeof window === "undefined" ? undefined : window.boardroomSketch;
}

/** From the strip: the app's window in the desktop app, or a tab when it runs in a browser. */
export function showApp() {
  const shell = desktop();
  if (shell) void shell.window.show();
  else window.open("/", "boardroom-sketch");
}

/** Only the desktop app has a strip of its own; in a browser it is a page like any other. */
export const hideStrip = () => void desktop()?.strip.hide();
