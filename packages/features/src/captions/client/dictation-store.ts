import { createStore } from "@app/features/shared/client/create-store";
import type { SpeechEvent, SpeechInput } from "@app/features/shared/client/desktop";
import { listen } from "@app/features/captions/client/speech";

type State = {
  phase: "off" | "starting" | "listening" | "stopping";
  partial: string;
  language: string;
  problem: string;
  last: string;
};

const initial: State = { phase: "off", partial: "", problem: "", last: "", language: "" };
const voice = createStore(initial, {
  whileUsed() {
    const hidden = () => {
      if (document.hidden) discardSpeech();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", discardSpeech);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", discardSpeech);
      discardSpeech();
      page++;
      saves = Promise.resolve();
    };
  },
});

export const useDictation = voice.useStore;
let current: SpeechInput | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let stopping: ReturnType<typeof Promise.withResolvers<void>> | undefined;
let saves = Promise.resolve();
let page = 0;

function close(problem = "") {
  const input = current;
  current = undefined;
  clearTimeout(timer);
  voice.set({ phase: "off", partial: "", problem });
  stopping?.resolve();
  stopping = undefined;
  return input;
}

/** Unlike Stop, Pause and navigation must not accept a trailing recognition result. */
export function discardSpeech() {
  close()?.abort();
}

export function startSpeech(
  save: (text: string) => Promise<unknown>,
  recover: (text: string) => void,
) {
  if (current) return;
  voice.set({ ...initial, phase: "starting" });
  const startedOn = page;
  function receive(event: SpeechEvent) {
    if (input !== current) return;
    switch (event.type) {
      case "ready":
        clearTimeout(timer);
        voice.set({ phase: "listening", language: event.text });
        break;
      case "unclear":
        voice.set({
          partial: "",
          problem: "Couldn’t make that out. Check the input device and try saying it again.",
        });
        break;
      case "partial":
        voice.set({ partial: event.text, problem: "" });
        break;
      case "final": {
        const text = event.text.trim();
        if (!text) return;
        voice.set({ partial: "", problem: "" });
        saves = saves.then(async () => {
          try {
            await save(text);
            if (startedOn === page) voice.set({ last: text });
          } catch (error) {
            // Never put a failed save in the draft of a different thought.
            if (startedOn !== page) return;
            const reason = error instanceof Error ? error.message : "Could not save this line.";
            const problem = `${reason} Check the draft below.`;
            if (input === current) close(problem)?.abort();
            else voice.set({ problem });
            recover(text);
          }
        });
        break;
      }
      case "error":
        close(event.text)?.abort();
        break;
      case "end":
        close(
          voice.get().phase === "stopping"
            ? ""
            : "The microphone stopped. Start it again to continue.",
        );
        break;
    }
  }
  let input: SpeechInput;
  try {
    input = listen(receive);
    current = input;
    timer = setTimeout(
      () => close("Microphone did not start. Check microphone access and try again.")?.abort(),
      20_000,
    );
  } catch (error) {
    close(error instanceof Error ? error.message : "Could not start the microphone.");
  }
}

export async function stopSpeech() {
  const input = current;
  const before = voice.get().problem;
  if (input) {
    if (voice.get().phase === "starting") discardSpeech();
    else {
      if (!stopping) {
        stopping = Promise.withResolvers<void>();
        voice.set({ phase: "stopping" });
        timer = setTimeout(
          () => close("Could not finish the last phrase. Check the transcript.")?.abort(),
          4_000,
        );
        try {
          input.stop();
        } catch (error) {
          close(
            error instanceof Error ? error.message : "Could not finish the last phrase.",
          )?.abort();
        }
      }
      await stopping?.promise;
    }
  }
  await saves;
  const problem = voice.get().problem;
  return !problem || problem === before;
}
