import { createStore } from "@app/features/shared/client/create-store";
import { desktop, type MicrophoneDevice } from "@app/features/shared/client/desktop";
import { inputError, supportsInputSelection } from "@app/features/captions/client/speech";

type Devices = {
  selected: string;
  inputs: MicrophoneDevice[];
  needsAccess: boolean;
  requesting: boolean;
  problem: string;
};

let generation = 0;
const devices = createStore<Devices>(
  { selected: "", inputs: [], needsAccess: false, requesting: false, problem: "" },
  {
    whileUsed() {
      if (!supportsInputSelection()) return () => {};
      const media = window.navigator.mediaDevices;
      const refresh = () => void refreshMicrophones();
      refresh();
      media?.addEventListener("devicechange", refresh);
      window.addEventListener("focus", refresh);
      return () => {
        generation++;
        media?.removeEventListener("devicechange", refresh);
        window.removeEventListener("focus", refresh);
      };
    },
  },
);

export const useMicrophones = devices.useStore;
export const selectInput = (selected: string) => devices.set({ selected });

export async function refreshMicrophones() {
  if (!supportsInputSelection() || document.hidden || devices.get().requesting) return;
  const request = ++generation;
  try {
    const native = desktop()?.dictation;
    const inputs = native
      ? await native.microphones()
      : (await window.navigator.mediaDevices.enumerateDevices())
          .filter(
            (device) =>
              device.kind === "audioinput" && device.deviceId && device.deviceId !== "default",
          )
          .map((device, i) => ({
            id: device.deviceId,
            label: device.label || `Microphone ${i + 1}`,
          }));
    if (request !== generation) return;
    const occurrences = new Map<string, number>();
    const named = inputs.map(({ id, label }) => {
      const count = (occurrences.get(label) ?? 0) + 1;
      occurrences.set(label, count);
      return { id, label: count === 1 ? label : `${label} (${count})` };
    });
    devices.set({ inputs: named, needsAccess: !native && !inputs.length, problem: "" });
  } catch (error) {
    if (request === generation)
      devices.set({ problem: `Could not list microphones. ${inputError(error)}` });
  }
}

export async function allowMicrophones() {
  const request = ++generation;
  devices.set({ requesting: true, problem: "" });
  try {
    const input = await window.navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of input.getTracks()) track.stop();
    if (request !== generation) return;
    devices.set({ requesting: false });
    await refreshMicrophones();
  } catch (error) {
    if (request === generation) devices.set({ requesting: false, problem: inputError(error) });
  }
}
