# Desktop shell

## The shell

`apps/desktop` is an Electron shell with no UI of its own. It starts the built web server
(`apps/web/.output`) as a bundled Bun sidecar and navigates its window to it.

- Keep the app a normal web server. The shell only supplies `PORT`, `HOST` and `DATABASE_PATH`.
- `scripts/prepare-resources.ts` installs the packages the server build leaves external (currently
  `@github/copilot-sdk`) and stages the Bun runtime for Electron Builder.
- `src/main.mjs` owns the window, updates and permissions. `src/server.mjs` starts and stops the sidecar.
  `src/recordings.mjs` does what a running recording needs: the tray icon, the strip above Teams (`/strip`), and
  asking before anything that would stop it. It learns about recordings from the app's own API.
- `src/preload.cjs` exposes only the narrow `window.boardroomSketch` API with context isolation and the sandbox
  enabled.
- Every way of closing goes through `recordings.ask`: the window, the tray, quitting and installing an update.
- `scripts/loading.ts` builds `loading/index.html` with Tailwind into `loading/dist` before development and packaging. This is the pencil line while the server starts, and the plain message with **Try again** when it
  does not. Set `BOARDROOM_SKETCH_DATA` to try the shell on another data folder.
- The main window uses Electron's hidden title bar and built-in window controls overlay. The shell
  reserves `titlebar-area-*` insets and keeps interactive controls out of the draggable header.
  The preload syncs Windows and Linux symbol contrast with the app theme. The recording strip stays frameless.

## Dev modes

- `desktop:dev` runs Vite in the launcher process and points Electron at its resolved local URL for hot reload. It prefers `127.0.0.1:3100` and tries the next port if busy.
- `desktop:dev:built` builds the web app and resources, then runs the same sidecar path as a release.
- `desktop:build` builds installers and `desktop:release` is its release alias.

## Updates

- `packages/features/src/updates` sees only `window.boardroomSketch.updates`; it is inert in a normal
  browser and outside production builds.
- Electron Builder writes GitHub-provider configuration into packaged apps and generates the
  `latest.yml` and `latest-mac.yml` updater metadata.
- The Desktop app workflow builds on Windows and macOS, then creates the release tag only after every
  build passes.
