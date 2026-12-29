// Electron's sandboxed preload contract is CommonJS, not ESM.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require("electron");

if (process.isMainFrame && process.platform !== "darwin") {
  window.addEventListener("DOMContentLoaded", () => {
    const root = document.documentElement;
    const sync = () =>
      ipcRenderer.send(
        "window:theme",
        root.dataset.theme
          ? root.dataset.theme === "light"
          : window.matchMedia("(prefers-color-scheme: light)").matches,
      );
    sync();
    new MutationObserver(sync).observe(root, { attributeFilter: ["data-theme"] });
  });
}

contextBridge.exposeInMainWorld("boardroomSketch", {
  dictation:
    process.platform === "win32"
      ? {
          microphones: () => ipcRenderer.invoke("dictation:microphones"),
          start(callback, deviceId) {
            if (!navigator.userActivation.isActive)
              throw new Error("Select Start microphone to begin.");
            const id = crypto.randomUUID();
            const listener = (_event, key, message) => {
              if (key !== id) return;
              if (message.type === "end" || message.type === "error") {
                ipcRenderer.removeListener("dictation:event", listener);
              }
              callback(message);
            };
            ipcRenderer.on("dictation:event", listener);
            ipcRenderer.send("dictation:start", id, deviceId);
            return {
              stop: () => ipcRenderer.send("dictation:stop", id, false),
              abort() {
                ipcRenderer.removeListener("dictation:event", listener);
                ipcRenderer.send("dictation:stop", id, true);
              },
            };
          },
        }
      : undefined,
  window: {
    show: () => ipcRenderer.invoke("window:show"),
  },
  strip: { hide: () => ipcRenderer.invoke("strip:hide") },
  startup: { retry: () => ipcRenderer.invoke("startup:retry") },
  updates: {
    check: () => ipcRenderer.invoke("updates:check"),
    install: () => ipcRenderer.invoke("updates:install"),
    onProgress(callback) {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on("updates:progress", listener);
      return () => ipcRenderer.removeListener("updates:progress", listener);
    },
  },
});
