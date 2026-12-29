import electronUpdater from "electron-updater";
import { app, BrowserWindow, ipcMain, nativeTheme, session, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listMicrophones, startDictation } from "@app/desktop/dictation.mjs";
import { createRecordingWatch } from "@app/desktop/recordings.mjs";
import { startServer, stopServer } from "@app/desktop/server.mjs";

const { autoUpdater } = electronUpdater;
const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appIdentifier = "dev.thivy.boardroomsketch";
const devUrl = process.env.BOARDROOM_SKETCH_DEV_URL;
const preload = path.join(appDirectory, "src", "preload.cjs");
const titleBarOverlay = (light) => ({
  color: "#00000000",
  symbolColor: light ? "#20201f" : "#f6f6f5",
  height: 44,
});
/** What the pages may ask of the computer. A prototype in its frame gets nothing else either. */
const ALLOWED_PERMISSIONS = new Set(["clipboard-sanitized-write", "fullscreen"]);

let mainWindow;
let origin;
let recordings;
let availableVersion;
/** It was agreed that the app closes, so nothing asks again. */
let leaving = false;
let dictation;

function discardDictation() {
  dictation?.input.abort();
  dictation = undefined;
}

// Keep the previous desktop app-data location so upgraded installs retain transcripts and settings.
app.setPath(
  "userData",
  process.env.BOARDROOM_SKETCH_DATA || path.join(app.getPath("appData"), appIdentifier),
);
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;

function leave() {
  leaving = true;
  app.quit();
}

function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  recordings?.refresh();
}

/** Opens the pencil line, starts the server and goes to the sketchbook, or says plainly what went wrong. */
async function start() {
  await mainWindow.loadFile(path.join(appDirectory, "loading", "dist", "index.html"));
  try {
    origin = devUrl ?? (await startServer((error) => void showProblem(error)));
    await mainWindow.loadURL(origin);
    recordings.refresh();
  } catch (error) {
    await showProblem(error);
  }
}

async function showProblem(error) {
  if (leaving || !mainWindow || mainWindow.isDestroyed()) return;
  origin = undefined;
  if (!mainWindow.webContents.getURL().startsWith("file:")) {
    await mainWindow.loadFile(path.join(appDirectory, "loading", "dist", "index.html"));
  }
  const payload = JSON.stringify({
    title: error instanceof Error ? error.message : "Boardroom Sketch could not start.",
    detail: error?.detail ?? "",
  });
  await mainWindow.webContents.executeJavaScript(
    `window.__showStartupError?.(${payload.replaceAll("<", "\\u003c")})`,
  );
  showMain();
}

function registerIpc() {
  const fromMain = (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Invalid desktop request.");
  };
  const fromEither = (event) => {
    if (!recordings?.isStrip(event.sender)) fromMain(event);
  };
  const handle = (channel, check, action) =>
    ipcMain.handle(channel, (event) => {
      check(event);
      return action();
    });

  handle("window:show", fromEither, showMain);
  ipcMain.on("window:theme", (event, light) => {
    if (
      process.platform !== "darwin" &&
      event.sender === mainWindow?.webContents &&
      event.senderFrame === event.sender.mainFrame &&
      typeof light === "boolean"
    ) {
      mainWindow.setTitleBarOverlay(titleBarOverlay(light));
    }
  });
  handle("strip:hide", fromEither, () => recordings.hideStrip());
  const canDictate = (event) =>
    process.platform === "win32" &&
    event.sender === mainWindow?.webContents &&
    event.senderFrame === event.sender.mainFrame &&
    isOwn(event.sender.getURL()) &&
    /^\/meetings\/\d+\/?$/.test(new URL(event.sender.getURL()).pathname);
  handle(
    "dictation:microphones",
    (event) => {
      if (!canDictate(event)) throw new Error("Open Think aloud to choose a microphone.");
    },
    listMicrophones,
  );
  ipcMain.on("dictation:start", (event, id, deviceId) => {
    const sender = event.sender;
    if (
      sender !== mainWindow?.webContents ||
      event.senderFrame !== sender.mainFrame ||
      typeof id !== "string"
    )
      return;
    if (!canDictate(event)) {
      sender.send("dictation:event", id, {
        type: "error",
        text: "Open Think aloud to use the microphone.",
      });
      return;
    }
    discardDictation();
    try {
      const input = startDictation((message) => {
        if (dictation?.id !== id) return;
        if (!sender.isDestroyed()) sender.send("dictation:event", id, message);
        if (message.type === "end" || message.type === "error") dictation = undefined;
      }, deviceId);
      dictation = { id, input };
    } catch (error) {
      console.error("Could not start Windows speech recognition.", error);
      sender.send("dictation:event", id, {
        type: "error",
        text: "Windows speech recognition could not start.",
      });
    }
  });
  ipcMain.on("dictation:stop", (event, id, abort) => {
    if (!dictation || event.sender !== mainWindow?.webContents || dictation.id !== id) return;
    if (abort) discardDictation();
    else dictation.input.stop();
  });
  handle("startup:retry", fromMain, () => {
    stopServer();
    void start();
  });
  handle("updates:check", fromMain, async () => {
    if (!app.isPackaged) return null;
    availableVersion = undefined;
    await autoUpdater.checkForUpdates();
    return availableVersion ? { version: availableVersion } : null;
  });
  handle("updates:install", fromMain, async () => {
    if (!app.isPackaged || !availableVersion) throw new Error("No desktop update is available.");
    await autoUpdater.downloadUpdate();
    // A meeting can start while it downloads; then it is asked about like any other way of closing.
    await recordings.ask(() => {
      leaving = true;
      autoUpdater.quitAndInstall();
    });
  });
}

function registerUpdater() {
  autoUpdater.on("update-available", ({ version }) => {
    availableVersion = version;
  });
  autoUpdater.on("update-not-available", () => {
    availableVersion = undefined;
  });
  autoUpdater.on("download-progress", ({ percent }) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("updates:progress", { percent: Math.round(percent) });
    }
  });
  autoUpdater.on("error", (error) => {
    console.error(`Desktop update error: ${error.message}`);
  });
}

const isOwn = (url) => origin !== undefined && new URL(url).origin === new URL(origin).origin;

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: "Boardroom Sketch",
    titleBarStyle: "hidden",
    titleBarOverlay:
      process.platform === "darwin" ? true : titleBarOverlay(!nativeTheme.shouldUseDarkColors),
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#202020" : "#eaeae8",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload },
  });
  recordings = createRecordingWatch({
    origin: () => origin,
    preload,
    mainWindow: () => (mainWindow?.isDestroyed() ? undefined : mainWindow),
    showMain,
    quit: leave,
  });

  const { webContents } = mainWindow;
  webContents.on("render-process-gone", discardDictation);
  webContents.on("destroyed", discardDictation);
  webContents.on("did-start-navigation", ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) discardDictation();
  });
  // Links to elsewhere, and a shared page to look at, open in the person's own browser.
  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || isOwn(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  webContents.on("will-navigate", (event, url) => {
    if (!isOwn(url)) event.preventDefault();
  });
  webContents.on("will-attach-webview", (event) => event.preventDefault());
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("close", (event) => {
    if (leaving) return;
    event.preventDefault();
    void recordings.ask(leave);
  });
  for (const change of ["focus", "blur", "minimize", "restore", "hide", "show"]) {
    mainWindow.on(change, () => recordings.refresh());
  }
  // The computer is shutting down. The server closes the recording at its last line.
  mainWindow.on("session-end", () => {
    leaving = true;
  });

  await start();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showMain);
  app.on("activate", showMain);
  app.on("before-quit", (event) => {
    if (leaving || !recordings) return;
    event.preventDefault();
    void recordings.ask(leave);
  });
  app.on("will-quit", () => {
    discardDictation();
    recordings?.close();
    stopServer();
  });
  app.on("window-all-closed", () => leave());
  app
    .whenReady()
    .then(async () => {
      session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) =>
        answer(ALLOWED_PERMISSIONS.has(permission)),
      );
      registerIpc();
      registerUpdater();
      await createWindow();
    })
    .catch((error) => {
      console.error("Boardroom Sketch could not open its window.", error);
      leave();
    });
}
