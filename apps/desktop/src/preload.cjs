// Electron's sandboxed preload contract is CommonJS, not ESM.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("boardroomSketch", {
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
