import { desktop, type SpeechEvent, type SpeechInput } from "@app/features/shared/client/desktop";

type Result = { isFinal: boolean; 0: { transcript: string } };

interface Recognition extends SpeechInput {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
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

const problems: Record<string, string> = {
  "not-allowed": "Allow microphone access for this site, then try again.",
  "service-not-allowed": "Speech recognition is blocked. Check your browser settings.",
  "audio-capture": "Check that a microphone is connected and available.",
  "no-speech": "No speech detected. Check the input device and try again.",
  "language-not-supported": "Speech recognition is not available for your browser language.",
  network:
    "The browser’s speech service is unavailable. Check your connection or use the Windows app.",
};

export function listen(send: (event: SpeechEvent) => void): SpeechInput {
  const native = desktop()?.dictation;
  if (native) return native.start(send);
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
  recognition.onerror = ({ error }) =>
    send({ type: "error", text: problems[error] ?? `Speech recognition stopped (${error}).` });
  recognition.onend = () => send({ type: "end" });
  recognition.start();
  return recognition;
}
