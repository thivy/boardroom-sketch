# Boardroom Sketch

An application that sketches a meeting as it happens, showing what was proposed, decided and left open, and turns the best ideas into clickable prototypes. Talk appears as loose pencil the moment people speak, and turns to ink when something is decided or somebody takes it on.

The idea behind it is in [docs/meeting-flow-idea.md](docs/meeting-flow-idea.md).

## Using it

**Workspace** has four views: **Library**, **My actions**, **Prototypes** and **Agent models**. The sidebar links directly to recent sessions.

Select **+** to the right of the workspace tabs for **New item**, **Import transcript**, **Record a meeting**, **Think aloud** or **Watch a sample**.

Open **Account and preferences** at the bottom of the sidebar. Under **Appearance**, choose **Light** or **Dark**.

Choose **New item** to save a blank page without starting a recording. Select its title to rename it.
Reopen it from **Library** whenever you're ready, then choose **Record a meeting** to select a Teams
meeting or **Think aloud** to type or dictate. The first recording keeps the same page and custom title.

Hover over a meeting toolbar icon or focus it with the keyboard to see its label. The numbers beside **Open items** and **Prototypes** stay visible.

In **Brief**, select the speaker count to see names. Use the overview counts to jump to decisions, assigned actions or items still open. Open items are grouped by what needs attention. Select an item to see its source.

Open **Map** to show or hide the transcript. Hover over a speaker dot or focus it with the keyboard to preview a turn. Use the arrow keys to move between dots and Enter to jump to the matching words. Longer transcripts show a selection of turns from start to finish.

**Import transcript** is available in Workspace and on empty pages. Download a Microsoft Teams
transcript as `.vtt` (preferred for precise timings) or `.docx` with timestamped speaker headings.
Choose **Import only** for local storage or **Import and analyse** to start a batched GitHub Copilot
reading. Follow it in **Agent activity**. If analysis can't start, the transcript stays saved;
choose **Understand it** on the meeting page to try again. Files can be up to 8 MB. Relative
timestamps are preserved, with the end of the transcript anchored to the time of import.
The Workspace library and Recent list show imported meetings by import time, not by the
calculated start of the transcript.

Switch between document previews and a compact list, or filter by session type in the library. The newest 12 saved sessions appear first; scroll down to load older ones. Search and filters cover the entire library. Press **Ctrl+K** (⌘K on Mac) for search, arrow through results and press **Enter** to open a match.

1. **Record a meeting.** Open **Record a meeting** → **Use Work IQ CLI**. Your calendar loads automatically. Join a scheduled Teams meeting with that account, notify participants and start transcription in Teams. Choose a meeting or enter its details under **Link or ID**, then **Start capture**. See [Work IQ setup](#teams-captions).
2. **Follow the conversation.** Live meetings open on the map. Hold `D` to see the last five minutes again. **Pause** keeps what is said out of the recording. **Brief** opens as soon as the first results arrive and updates as analysis continues. Choose **Map** for Flow and Graph without the written brief below them. Later updates respect your choice. In a saved Map, **Play** beside the transcript toggle enlarges the current speaker dot as the conversation unfolds. Select a dot to pause there, or **Stop playback** to return to the full meeting.
3. **Let it understand.** The first time, it asks before anything is sent to GitHub Copilot and says under which account. Without that, recording and replay still work.
   The analysis steps share this meeting’s saved context, not a chat. If someone calls mobile checkout “the pilot”, later mentions of “pilot” can bring back the current item through its earlier quotes, even after you rename it.
4. **Review open items.** When people start to wrap up, unfinished items slide in. Select an item to inspect the original words or hold a decision or action to confirm it. Your changes are preserved.
5. **Try the ideas.** Open **Prototypes → Ideas** in a meeting or thought. Review the evidence, edit or dismiss an idea, or choose **Build prototype**. The **Prototypes** tab shows progress and working versions. Use **Review changes** to decide when to build the next version.

No meeting? **Watch a sample**, or open **Think aloud**. Choose **Start microphone**, wait for **Listening**, then speak. Each completed phrase becomes a transcript line. **Stop microphone** finishes the last phrase. Pausing, hiding or leaving the page turns off the mic; start it again when ready. You can also type a line and press Enter. Switch between **Brief** and **Map** while recording. Brief shows your saved words until a summary is available, so it also works without Copilot.

Use **Default microphone** beside the mic button to choose an input before or during dictation. Switching finishes the last phrase and then starts the new input. Wait for **Listening** before speaking again. The selection is local to the open thought and does not change the system default.

The Windows desktop app uses an installed Windows speech recognition language pack. Check **Settings → Privacy & security → Microphone → Let desktop apps access your microphone** if it cannot start. Supported browsers use Web Speech and may send audio to their speech service. Choose **Show microphones** if the browser needs permission to list inputs. In browsers without audio-track selection, change the input in browser settings. The app stores text, not audio. If recognition is unavailable, use keyboard dictation in the text box.


Teams recording runs on the server, not in the page, so closing the page never stops it. Everything is kept in one SQLite file on this computer.

## Visual notes

Open a meeting or thought and choose **Visual notes → Add visual note**. Notes stay inside sessions, not in the top-level library. Choose **Attach unfiled note** to bring an older board without a linked session into the current one.

Visual notes recognise **Post-its, headings, handwriting, diagrams and sketches**. Drop, paste or choose JPEG, PNG or WebP photos. **Before you erase** checks the images locally for possible glare, blur and low detail. Add a close-up if needed. Save up to 40 photos as one capture; for a large wall, add photos in batches (100 MB encoded per save).

- **Board** opens detected Post-its in Excalidraw. Move or resize a sticky, double-click its text to edit, or add arrows, shapes, labels and freehand annotations. Each photo has its own drawing. Changes autosave locally after a short pause or when switching away.
- Open a visual note inside the meeting or thought, alongside **Brief** and **Map**. Select a Post-it in **Notes** or on the board, then switch between **Board** and **Photo** to compare its current and original positions. Drag or scroll to pan the photo, pinch or Ctrl/⌘-scroll to zoom, and click the zoom percentage to fit. Choose **Analyse again** to detect Post-its on an older photo.
- **Board** can also show a drawing without any Post-its. Headings, shapes and strokes are editable. Intricate artwork may be preserved as a movable image cut from the original photo. Only physical stickies become pins. If the detector missed a sticky, use **Photo → Mark Post-it** to outline it and enter its text. You can also work manually with Copilot disabled. **Ctrl+K** finds notes by their text.
- **Connections** links a pin or the whole note to another board, a meeting or a transcript line. Suggestions compare wording locally, not intent. Widen the scope with **Look across Workspace**. A missing match is a prompt to check, not proof that nothing happened.
- **Disable Copilot for this note** keeps the note local. Leave it unchecked and saving starts background analysis of each new photo with the chosen GitHub account. Copilot gets a re-encoded preview of the whole image, not the original file or its location metadata. Choosing files alone sends nothing. Confidential sources block analysis.
- To refresh a board, select a photo and choose **Analyse again** in **Notes**. This sends the full image preview without previous masks. A successful read replaces that photo’s generated pins and interpretations, preserving your edits, linked evidence and other photos. A failed read leaves the previous content intact. **Choose regions and mask** is a separate, additive read for selected areas. If no account is available, the note remains saved and you can choose an account and retry.
- **Automatic idea capture** in Account and preferences adds eligible Post-its to **Ideas** in the linked meeting or thought. Capture never starts a build. See [Prototypes](docs/prototypes.md).

## Recovering from display errors

If a panel or card fails, choose **Try again** inside it. This remounts only that region,
not the entire workspace. Unsaved edits in the failed region may be lost. A failed details
panel can also be closed. A page-level failure offers a retry or **Back to Workspace**.
Recording runs on the server independently of these views.

Unexpected errors in browser actions or background promises show a dismissible notice.
Check whether the action took effect before repeating it. The app does not automatically
repeat writes, start another recording or send another model request to recover.

## Design system

Open `/design-system` for interactive examples of every shared component. Jump to Controls, Forms, Overlays, Display or the searchable Hugeicons gallery. Try the themes and accents, seek through the sample transcript, add an action and check it off. **Reset preview** restores the examples. These controls only affect the preview; no meetings, account or saved preferences are used.

The app defaults to dark and remembers the light or dark choice in the sidebar. The [shared stylesheet](packages/ui/src/styles.css) themes ui-sdk in Tailwind’s components layer. Use [ui-sdk wrappers](packages/ui/src/components) and the `workspace-pane`, `panel-surface` and `field-surface` utilities for borderless layers. Reserve `floating-surface` and `sticky-surface` for overlays and pinned controls. Keep focus outlines and meaningful status marks. Use 8 px between related controls, 16–24 px inside panels and 24–32 px between sections. Only runtime values such as board geometry and sampled colours use typed custom properties. Electron startup and the prototype frame compile separate Tailwind entries so they work offline.

Use [Panel](packages/ui/src/components/panel.tsx) for raised, shelf and sticky panels. Compose its header, title, body and footer as needed. Use `render` to retain a form, list or aside instead of adding another wrapper. Keep page-specific grid layouts and breakpoints in the feature.

Use `font-serif` for page and document titles. Body copy, controls and section labels use the native sans stack. Both stacks use installed fonts only: Segoe UI Variable and Georgia on Windows, the system sans and New York on Apple devices, and Roboto and Noto Serif on Android where available. Use regular (400), `font-medium` (450) and `font-semibold` (500) for subtle emphasis. Static fonts use the closest available weight.

Use the shared [icon catalogue](packages/ui/src/components/icons.tsx) for controls. Reuse the same named icon for each feature across navigation, menus and pages. Toolbar icons default to 16 px with a 1.75 stroke. Label icon-only controls on the button; icons next to text are decorative.

Use the shared [Scroll Area](packages/ui/src/components/scroll-area.tsx) for scrollable React panels and lists. Its scrollbars overlay the content only when it overflows. Size the outer area with `className`, put layout and padding on `contentClassName`, and pass scroll handlers and refs directly to the viewport through the wrapper.

Use [Motion for React](packages/ui/src/components/motion.tsx) for view changes. `useEntrance` attaches to the existing element: use `page` for navigation, `left` or `right` for panes, `fade` for canvases and `detail` for small changes. Pass a stable view identifier, not a query result or a timer. Transitions take 140–200 ms, respect reduced motion and never delay input. Keep menu highlights immediate and let ui-sdk manage popup mounting and dismissal.

## The repository

A [Bun](https://bun.sh) workspaces monorepo around a thin [TanStack Start](https://tanstack.com/start) app.

Use `@app/<workspace>/...` for local imports and re-exports, including within a package.
For example, use `@app/features/graph/server/plan` inside the graph feature and
`@app/features/graph/server` from the web app. Keep cross-workspace imports on public exports.
TypeScript and Bun use `tsconfig.base.json`, Vite reads those paths, and Electron uses a
package self-reference so the same imports work in a packaged build.

```
apps/web                 Routes and wiring. Nothing else.
apps/desktop             Electron shell: the web app in a window, with a bundled Bun server.
packages/features        One folder per feature, with a client and a server:
  captions               Recording, the live transcript, thinking aloud
  graph                  Understanding a meeting: the flow, editing, wrap-up, series
  pocs                   Prototypes: building, checking, showing, changing
  chat                   Questions about a meeting
  design-system          Interactive component previews with local sample data
  sketchbook             Home, the sample, search, my actions
  visual-notes           Photo capture, pins, evidence and editable Excalidraw boards
  meeting                The page that brings those together
  settings               The GitHub account and preferences
  updates                The desktop app's updates
  shared                 What several features need, including the drawing itself
packages/ui              ui-sdk components, overlay Scroll Area, Hugeicons and shared Tailwind theme.
packages/contracts       Types and ports shared by client, server and adapters.
packages/teams-workiq    Reads scheduled Teams meeting transcripts through Work IQ.
packages/agents          Agent definitions, GitHub accounts and the Copilot SDK runtime.
packages/storage-sqlite  Every store, in one SQLite file, with Bun's `bun:sqlite`.
```

`web` depends on everything. `features` depends on `ui` and `contracts`. The adapters depend only on `contracts`. `bun lint` enforces this. Packages ship TypeScript source; Vite compiles them as part of the app.

- [Documentation home](https://thivy.github.io/boardroom-sketch/): user journeys, the interactive meeting graph and Workshop Crew. [Open locally](docs/index.html).
- [Agent reference](docs/agent-reference.html): capabilities, prompts and schemas for all 13 agents. After changing prompts, run `bun packages/agents/scripts/refresh-reference.ts` to refresh the embedded examples offline, or add `--check` to verify them. The script uses fictional input and the mock Copilot client.
- [docs/graph-model.md](docs/graph-model.md): what a meeting's graph holds, and its rules.
- [docs/graph-pipeline.md](docs/graph-pipeline.md): how words become a graph.
- [Work IQ real-time transcripts](docs/work-iq-transcripts-idea.md): proposal to replace Teams caption scraping, including access, privacy and recovery.
- [Agent activity](docs/agent-island.md) shows the number of running agents by role. The [Agent Board](docs/agent-board.md) schedules their work in the background.
- [docs/prototypes.md](docs/prototypes.md): how an idea becomes a prototype, and why it is safe to open one.
- [Workshop Crew](https://thivy.github.io/boardroom-sketch/workshop-crew.html): a [concept proposal](docs/workshop-crew.html) for background agents that help during workshops.

## Your data

The database is `./data/transcripts.db`, relative to where the server runs (so `apps/web/data` with `bun run dev`; git-ignored). Set `DATABASE_PATH` (or the older `TRANSCRIPTS_DB`) to use another file. **Set it whenever you try something out**, or you are working on your real meetings.

- An older database is brought up to date the first time the app opens it. No recording or graph is lost, but older versions of the app cannot read it afterwards, so copy the file first if you may want to go back.
- Deleting a meeting hides it for an hour, then removes it for good with its graph, chats and prototypes.
- Transcript lines are read-only. Pause recording before a private discussion. Words already sent to Copilot cannot be taken back.

## GitHub Copilot

Open **Workspace → Agent models** to set defaults for new items. Each Copilot account starts with **Claude Sonnet 5.6**. New meetings, thoughts, empty items and imports copy the workspace choices at creation. Later changes to Workspace do not change existing items.

Inside an item, **Visual notes** sits beside **Map**, and **Agent models** opens on the right. Choose the model and reasoning effort separately. **Default** inherits the item's choice or its original workspace settings. Reasoning starts at Medium when supported, otherwise the model's own default. **Read Post-its** needs photo support. An unavailable model is never silently replaced.

Choose **Save changes** directly or **Review changes** first. **Restore defaults** clears overrides in the current scope. Saving affects new requests, not work underway, and never enables analysis or rereads meetings. **Check again** refreshes access. Ask offers a separate conversation when its model changes.

In a saved recurring meeting, **Map → Review themes → Preview new themes** sends dated topics to Find themes, not entire transcripts. It needs four topics across two meetings, with no live meeting or previously restricted item in the series. Review the suggested links before replacing saved themes. The preview expires after ten minutes.

The drawing's understanding, the chat and the prototypes use GitHub Copilot under an account from the GitHub CLI (`gh auth login`). You choose which one, in the app; it never changes the active account in your terminal, never uses another account by itself, and never stores a token. Usage counts against that account. All agents, including Build demo, use the [workspace and item settings](docs/workspace-agent-models.md).

The [catalogue](packages/agents/src/copilot/index.ts) lists all agents. Each agent has its own folder under [packages/agents/src](packages/agents/src), with the same layout as [Extract](packages/agents/src/extract):

- [agent.ts](packages/agents/src/extract/agent.ts) calls `client.createSession()` directly with the bound model and reasoning effort and owns sending, timeouts and cleanup.
- [prompt.ts](packages/agents/src/extract/prompt.ts) builds the request from approved inputs when the formatting is substantial. Small builders stay in the agent file.
- [instructions.ts](packages/agents/src/extract/instructions.ts) holds the agent’s instructions and fixed prompt text.
- [schema.ts](packages/agents/src/extract/schema.ts) defines the structured response. Ask and Build demo return text, so they omit this file.

The [shared session settings](packages/agents/src/copilot/session-settings.ts) supply the selected account, empty working directory, disabled tools and permission policy. They never open a session. Rules and typed response validation live in [shared](packages/agents/src/shared).

Open the agents once per job with `const agents = await openAgents()`. When a feature has already verified a specific account, use `agentsFor(account)` instead. Both come from [settings wiring](apps/web/src/settings-handlers.ts) and bind the workspace choices for the job. The [account-bound catalogue](packages/agents/src/copilot/index.ts) keeps the same identity through retries and handoffs. Queued prototypes recheck the approved account before briefing, generation and repairs. If the account changes, the job stops. [Ask](packages/agents/src/ask/agent.ts) opens or resumes a conversation for that meeting and account. Build demo streams code and handles revisions and repairs.

Structured agents use one Zod schema to generate Copilot’s response format, validate replies and infer the TypeScript result. For example, `await agents.readPostIts({ jpegBase64 }, signal)` returns a typed `value` with `kind`, `pins` and `insights`, plus model and timing metadata. Use `AgentResult<"readPostIts">` for the value type. Only the prepared prompt and approved attachments are sent as input. Label maps stay local for checking evidence.

Features supply the meeting-specific context and check evidence and permissions. Only the app wiring imports [the Copilot adapter](packages/agents/src/copilot) to run the agents under the selected account. A reusable definition is not a shared conversation.

The Copilot SDK is not bundled into the server build: it finds its runtime in a platform package (about 190 MB) at run time, so it is installed next to it.

## Teams captions

Teams capture now uses [Work IQ real-time transcripts (preview)](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/real-time-transcripts).
Use the desktop app or a local loopback server. Live captions alone are not sufficient.
The organizer's tenant must allow AI and Work IQ transcript access, and your tenant must permit
the Work IQ subscription operations. Words typically arrive 15–60 seconds late, sometimes longer.

- **Local CLI:** Install [Work IQ](https://github.com/microsoft/work-iq) and sign in using
  `workiq auth login`. **Use Work IQ CLI** verifies the CLI's default account.
  **Calendar** opens first and loads today's Teams meetings, including up to five recent meetings
  from the past week and upcoming meetings through at least the next 12 hours. Times are local.
  For older Teams links, the app looks up the selected invitation only when you start capture.
  It uses the Teams join link in the invitation just like a pasted link. If Work IQ cannot
  identify that meeting, it can retry with the invitation's organizer and chat thread.
  A meeting running past its scheduled end
  can still be captured, but this does not retrieve transcripts from finished calls.
  Calendar access and capture are separate actions. This mode uses the CLI's MCP tools to
  check the previous five minutes every four seconds for delayed transcript segments, not the
  authenticated SSE URL. Only words captured since Start or Resume are kept.
  If Start capture fails, the form keeps the meeting details for a retry until you leave the page.
  Stop capture when you leave; an empty response cannot reliably indicate the meeting ended.
- **Direct streaming:** Under **Advanced**, enter your organization's Boardroom Sketch Entra
  public client application ID and tenant ID or domain. The server can prefill these from
  `WORKIQ_CLIENT_ID` and `WORKIQ_TENANT_ID` (default `organizations`). Enable public client
  flows and grant admin consent for the delegated `WorkIQAgent.Ask` permission. Follow the
  Microsoft device sign-in prompt. This uses an in-memory MSAL session, not the CLI's client
  ID or credential cache. Disconnecting does not sign you out of the CLI.
- **Privacy:** Pause stops this app's capture, not Teams transcription. Words still in transit
  may be missing after stop. No transcript is sent to GitHub Copilot without analysis consent.
  Ad hoc and 1:1 call discovery aren't supported. Use **Import transcript** for saved exports.

For an offline check, run `bun test packages/teams-workiq apps/web/test/workiq.test.ts` using a
scratch `DATABASE_PATH`. These tests use fictional meetings and do not access your calendar.

## Desktop app (Electron)

`apps/desktop` wraps the app in a native window. The app needs its server (it talks to Work IQ, keeps transcripts in SQLite and calls the Copilot SDK), so Electron ships the built server as a resource and starts it with a bundled Bun binary (a sidecar) on a local port. The window loads it from `127.0.0.1`, and the sidecar stops when the app closes.

- **Closing it while recording asks first:** keep recording in the background (with a tray icon), stop and close, or cancel. While Teams is in front, a slim strip stays above it with the recording mark, the latest words and new decisions.
- Transcripts are kept in the app data folder (`%APPDATA%\dev.thivy.boardroomsketch\transcripts.db` on Windows), not where the app was started from.
- The Copilot SDK is not bundled into the server, so `prepare:resources` installs it next to the server. That brings its runtime package, which makes the installer large (about 200 MB).
- The sidecar is a copy of the Bun that runs the build (CI pins it to the version in `packageManager`), so build on the OS you are targeting.

Electron provides its own renderer runtime, so no Rust toolchain or system webview is needed.

```bash
bun run desktop:dev       # opens the window on the Vite dev server: hot reload for web code
bun run desktop:dev:built # builds the web app and runs it from the bundled Bun sidecar, as in a release
bun run desktop:build     # local installers under apps/desktop/dist
bun run desktop:release   # release alias; the workflow supplies signing certificates when available
```

`desktop:dev` starts Vite on `127.0.0.1:3100` so it can run beside `bun run dev` on port 3000. If 3100 is busy, Vite picks the next available port and Electron opens that address. Quitting Electron stops the dev server. Edits to web code hot reload in place. The Electron main process restarts when this command is rerun. It needs no sidecar, so nothing has to be prepared first, but it stores transcripts where `bun run dev` does (`./data` in `apps/web`), not in the app data folder. Use `desktop:dev:built` to test the sidecar, the data folder and the startup error screen; it runs the production build, so run it again after changing web code.

### Download a build from GitHub

The `Desktop app` workflow (`.github/workflows/desktop.yml`) builds the installers for Windows (`.msi`, `.exe`) and macOS (`.dmg`). Actions → _Desktop app_ → _Run workflow_ has one choice, **bump**:

- **`none` (the default): just build.** Download the installers from the run's **Artifacts** (kept for 30 days). Nothing is tagged or published.
- **`patch`, `minor` or `major`: release.** It finds the latest `vX.Y.Z` tag (the first release is `v0.1.0`) and works out the next one, builds on Windows and macOS, and only when both builds pass creates that tag on the built commit and attaches the installers to a GitHub Release with generated notes. A failed build leaves no tag, so the version number is not used up. Run it on `main`.
- **Pushing a tag by hand** also builds and publishes a release for it:

  ```bash
  git tag v0.1.0 && git push origin v0.1.0
  ```

### Automatic updates

The installed desktop app checks the latest GitHub Release for a newer version when it starts and every 6 hours. When there is one, a card appears in the corner with **Update and restart**: it downloads the update, installs it and restarts the app. Nothing happens in a normal browser.

How it fits together:

- A `v*` tag build sets the app version from the tag. Electron Builder signs packages when the workflow's `CSC_*` or `WIN_CSC_*` secrets are configured and publishes the standard `latest.yml` or `latest-mac.yml` metadata next to the installers.
- The packaged Electron main process checks the GitHub Release feed. A sandboxed preload bridge exposes only the check, download/install and progress operations to the banner in `packages/features/src/updates`.
- Automatic updates require code-signed macOS builds. Keep the signing secrets configured for releases that should update installed macOS apps; Windows SmartScreen trust also depends on the signing certificate.

Release steps: run the **Desktop app** workflow (Actions → _Desktop app_ → _Run workflow_, on `main`) and choose `patch`, `minor` or `major` as the bump. See [Download a build from GitHub](#download-a-build-from-github) for what it does.

Without signing secrets, Windows SmartScreen and macOS Gatekeeper warn on first run. The installer version comes from `apps/desktop/package.json`; release workflows replace it with the tag's version.

## Getting started

```bash
bun install
bun run dev        # http://localhost:3000
```

## Scripts

| Command                 | What it does                                                   |
| ----------------------- | -------------------------------------------------------------- |
| `bun run dev`           | Start the Vite dev server                                      |
| `bun run build`         | Production build of `apps/web`                                 |
| `bun run start`         | Serve the production build (Nitro)                             |
| `bun run typecheck`     | Lint and typecheck every workspace with Bun's built-in checker |
| `bun run typecheck:tsc` | Typecheck with `tsc` in each workspace                         |
| `bun run lint`          | `bun lint` (rules in `bunfig.toml`)                            |
| `bun run lint:types`    | `bun lint` plus the type check, without the desktop check      |
| `bun run fmt`           | `bun fmt` (`fmt:check` to verify)                              |
| `bun test`              | Run package tests (`bun:test`)                                 |
