// Electron's sandboxed preload contract is CommonJS, not ESM.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("boardroomSketch", {
  dictation:
    process.platform === "win32"
      ? {
          start(callback) {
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
            ipcRenderer.send("dictation:start", id);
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
    minimize: () => ipcRenderer.invoke("window:minimize"),
    toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
    close: () => ipcRenderer.invoke("window:close"),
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
