import { desktop, type SpeechEvent, type SpeechInput } from "@app/features/shared/client/desktop";

type Result = { isFinal: boolean; 0: { transcript: string } };

interface Recognition extends SpeechInput {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(track?: MediaStreamTrack): void;
  onstart: () => void;
  onnomatch: () => void;
  onresult: (event: { resultIndex: number; results: ArrayLike<Result> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
}

type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function browserEngine() {
  const browser: RecognitionWindow = window;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function speechSupport() {
  const shell = desktop();
  if (shell) return shell.dictation ? "windows" : "unsupported";
  return typeof window !== "undefined" && browserEngine() ? "browser" : "unsupported";
}

export function supportsInputSelection() {
  const support = speechSupport();
  if (support !== "browser") return support === "windows";
  const { mediaDevices, userAgent } = window.navigator;
  if (!mediaDevices?.enumerateDevices || !mediaDevices.getUserMedia) return false;
  // Older engines silently ignore start(track) and record the default microphone instead.
  const chromium = /(?:Chrome|Chromium)\/(\d+)/.exec(userAgent);
  const firefox = /Firefox\/(\d+)/.exec(userAgent);
  return Number(chromium?.[1]) >= 135 || Number(firefox?.[1]) >= 160;
}

export function inputError(error: unknown) {
  switch (error instanceof Error || error instanceof window.DOMException ? error.name : "") {
    case "NotAllowedError":
      return "Allow microphone access for this site, then try again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "That microphone is unavailable. Choose another input.";
    case "NotReadableError":
      return "The microphone is busy. Close other apps using it or choose another input.";
    default:
      return error instanceof Error ? error.message : "Could not access the microphone.";
  }
}

const problems: Record<string, string> = {
  "not-allowed": "Allow microphone access for this site, then try again.",
  "service-not-allowed": "Speech recognition is blocked. Check your browser settings.",
  "audio-capture": "Check that a microphone is connected and available.",
  "no-speech": "No speech detected. Check the input device and try again.",
  "language-not-supported": "Speech recognition is not available for your browser language.",
  network:
    "The browser’s speech service is unavailable. Check your connection or use the Windows app.",
};

export function listen(send: (event: SpeechEvent) => void, deviceId: string): SpeechInput {
  const native = desktop()?.dictation;
  if (native) return native.start(send, deviceId);
  const Engine = browserEngine();
  if (!Engine || desktop())
    throw new Error("Speech recognition is unavailable. You can still type.");
  const recognition = new Engine();
  recognition.lang = navigator.language;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onstart = () => send({ type: "ready", text: recognition.lang });
  recognition.onnomatch = () => send({ type: "unclear" });
  let committed = 0;
  recognition.onresult = ({ results, resultIndex }) => {
    // Browsers repeat earlier final results and revise the interim tail in place.
    for (let i = Math.max(committed, resultIndex); i < results.length; i++) {
      if (!results[i].isFinal) break;
      committed = i + 1;
      const text = results[i][0].transcript.trim();
      if (text) send({ type: "final", text });
    }
    const partial = Array.from(results)
      .slice(committed)
      .map((result) => result[0].transcript);
    send({ type: "partial", text: partial.join(" ").trim() });
  };
  let stream: MediaStream | undefined;
  let closed = false;
  let started = false;
  function release() {
    closed = true;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
  }
  function fail(text: string) {
    if (closed) return;
    release();
    send({ type: "error", text });
  }
  recognition.onerror = ({ error }) =>
    fail(problems[error] ?? `Speech recognition stopped (${error}).`);
  recognition.onend = () => {
    if (closed) return;
    release();
    send({ type: "end" });
  };
  if (!deviceId) {
    recognition.start();
    started = true;
  } else {
    if (!supportsInputSelection()) throw new Error("Choose your microphone in browser settings.");
    void window.navigator.mediaDevices
      .getUserMedia({ audio: { deviceId: { exact: deviceId } } })
      .then((input) => {
        stream = input;
        if (closed) return release();
        const [track] = stream.getAudioTracks();
        if (!track || track.readyState !== "live") return fail("Choose an available microphone.");
        track.onended = () => fail("The microphone disconnected. Choose another input.");
        recognition.start(track);
        started = true;
      })
      .catch((error) => fail(inputError(error)));
  }
  return {
    stop: () => recognition.stop(),
    abort() {
      release();
      if (started) recognition.abort();
    },
  };
}
