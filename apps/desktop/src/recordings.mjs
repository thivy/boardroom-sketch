import { BrowserWindow, dialog, Menu, nativeImage, Notification, screen, Tray } from "electron";

const LOOK_EVERY_MS = 2_500;
const STRIP = { width: 620, height: 60 };

/** A dot for the tray: red while it records, grey while it is paused or done. */
function dot(red) {
  const size = 32;
  const pixels = Buffer.alloc(size * size * 4);
  const [r, g, b] = red ? [217, 72, 46] : [140, 135, 125];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x - 15.5, y - 15.5);
      const inside = Math.min(1, Math.max(0, 10.5 - distance));
      const ring = Math.min(1, Math.max(0, 1.6 - Math.abs(distance - 13.6)));
      const alpha = Math.max(inside, ring);
      // Bitmaps are BGRA with the colour already multiplied by its alpha.
      pixels.set(
        [b * alpha, g * alpha, r * alpha, 255 * alpha].map(Math.round),
        (y * size + x) * 4,
      );
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size, scaleFactor: 2 });
}

/**
 * Everything the shell does because a meeting is being recorded: the tray icon, the strip that stays above
 * Teams, and asking before anything that would stop it.
 */
export function createRecordingWatch({ origin, preload, mainWindow, showMain, quit }) {
  let recordings = [];
  let tray;
  let strip;
  /** The strip was put away for the recording that is running. */
  let stripHidden = false;
  let stripPlace;

  async function look() {
    const address = origin();
    if (!address) return [];
    const response = await fetch(`${address}/api/captions/recordings`, {
      signal: AbortSignal.timeout(4_000),
    });
    return response.ok ? await response.json() : [];
  }

  const isAway = () => {
    const window = mainWindow();
    return !window || !window.isVisible() || window.isMinimized() || !window.isFocused();
  };

  // ---- the tray ----

  function showTray() {
    const window = mainWindow();
    const needed = recordings.length > 0 || (window && !window.isVisible());
    if (!needed) {
      tray?.destroy();
      tray = undefined;
      return;
    }
    const going = recordings.some((item) => item.state === "recording");
    tray ??= (() => {
      const created = new Tray(dot(true));
      created.on("click", showMain);
      return created;
    })();
    tray.setImage(dot(going));
    tray.setToolTip(
      recordings.length > 0
        ? `Boardroom Sketch: ${going ? "recording" : "paused"} ${recordings.map((item) => item.title).join(", ")}`
        : "Boardroom Sketch: everything is saved",
    );
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Open Boardroom Sketch", click: showMain },
        ...recordings.map((item) => ({
          label: `Stop recording ${item.title}`,
          click: () => void stop(item).then(refresh),
        })),
        ...(recordings.length > 0 && stripHidden
          ? [
              {
                label: "Show the strip",
                click: () => {
                  stripHidden = false;
                  showStrip();
                },
              },
            ]
          : []),
        { type: "separator" },
        { label: "Quit", click: () => void ask(quit) },
      ]),
    );
  }

  // ---- the strip ----

  function showStrip() {
    const wanted = recordings.length > 0 && !stripHidden && isAway();
    if (!wanted) {
      strip?.hide();
      return;
    }
    if (!strip || strip.isDestroyed()) {
      const { workArea } = screen.getPrimaryDisplay();
      strip = new BrowserWindow({
        ...STRIP,
        x: Math.round(workArea.x + (workArea.width - STRIP.width) / 2),
        y: workArea.y + 12,
        ...stripPlace,
        show: false,
        frame: false,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        title: "Boardroom Sketch",
        backgroundColor: "#15171e",
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload },
      });
      strip.setAlwaysOnTop(true, "floating");
      // Sharing the whole screen must not show the others what is written here.
      strip.setContentProtection(true);
      strip.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      strip.on("moved", () => {
        const { x, y } = strip.getBounds();
        stripPlace = { x, y };
      });
      strip.once("ready-to-show", () => showStrip());
      void strip.loadURL(`${origin()}/strip`);
      return;
    }
    // Never takes the focus away from Teams.
    if (!strip.isVisible() && !strip.webContents.isLoading()) strip.showInactive();
  }

  function hideStrip() {
    stripHidden = true;
    strip?.hide();
    showTray();
  }

  // ---- keeping up ----

  async function refresh() {
    const before = recordings;
    recordings = await look().catch(() => recordings);
    if (before.length > 0 && recordings.length === 0) {
      stripHidden = false;
      strip?.destroy();
      strip = undefined;
      const window = mainWindow();
      if (window && !window.isVisible() && Notification.isSupported()) {
        const note = new Notification({
          title: "Saved",
          body: `${before.map((item) => item.title).join(", ")} is in your sketchbook.`,
          silent: true,
        });
        note.on("click", showMain);
        note.show();
      }
    }
    showTray();
    showStrip();
  }

  const stop = (recording) =>
    fetch(
      `${origin()}/api/captions/recordings?meeting=${encodeURIComponent(recording.meetingId)}`,
      {
        method: "DELETE",
      },
    );

  /** Closing would end the recording, so it asks first. `leave` closes the app. */
  async function ask(leave) {
    recordings = await look().catch(() => []);
    if (recordings.length === 0) return leave();
    const window = mainWindow();
    const options = {
      type: "question",
      title: "Boardroom Sketch",
      message: `${recordings.map((item) => `“${item.title}”`).join(" and ")} is still being recorded`,
      detail: "Everything so far is saved.",
      buttons: ["Keep recording in the background", "Stop and close", "Cancel"],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    };
    const { response } =
      window && window.isVisible()
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
    if (response === 0) {
      window?.hide();
      await refresh();
    }
    if (response === 1) {
      await Promise.allSettled(recordings.map(stop));
      leave();
    }
  }

  const timer = setInterval(() => void refresh(), LOOK_EVERY_MS);

  return {
    ask,
    refresh: () => void refresh(),
    hideStrip,
    isStrip: (contents) =>
      strip !== undefined && !strip.isDestroyed() && contents === strip.webContents,
    close() {
      clearInterval(timer);
      strip?.destroy();
      tray?.destroy();
    },
  };
}
