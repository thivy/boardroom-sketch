# Ports and adapters

A feature depends on a port, which is a type in `packages/contracts`. An adapter package implements it. The app connects the two.

## Packages

- `packages/contracts` holds the types shared by client, server and adapters. It includes the ports: `CaptionSource`, the stores (`TranscriptStore`, `GraphStore`, `PipelineLog`, `SettingsStore`, `VisualNoteStore`, `ChatStore`, `PocStore`, `SeriesStore`, `LibraryStore`, `Housekeeping`), `ChatSession`, `GitHubAccounts`, and the observers that connect features (`RecordingObserver`, `IdeaObserver`).
- `packages/teams-cdp` implements `CaptionSource` over the Chrome DevTools Protocol.
- `packages/storage-sqlite` implements the stores. See [storage-sqlite.md](storage-sqlite.md).
- `packages/agents/src/copilot/index.ts` binds agents to the selected account. Each `agent.ts` calls `client.createSession()` directly with `sessionSettings` and owns its session lifecycle. Only Ask resumes sessions. Keep prompts in `instructions.ts`, structured responses in `schema.ts` and common rules in `shared/`. Feature servers import types and pure helpers from `@app/agents`; tests can use `@app/agents/testing`. Only app wiring imports the SDK adapter `@app/agents/copilot`.

## Rules (`bun lint` enforces the import limits)

- An adapter must not import `@app/features`, `@app/ui`, React or a web framework. This applies to `teams-cdp`, `storage-sqlite` and `agents`.
- A feature's server must not import an adapter. The app wires it in `apps/web/src/<feature>-handlers.ts`. Inject `openAgents` from `settings-handlers.ts` or, for work tied to a verified identity, inject `activeAccount` and `agentsFor`. Queued prototypes must recheck the approved identity before each call.
- `apps/web` is not allowed to import `@app/contracts`, `node:*` or the Copilot SDK in its route files. Only the `*-handlers.ts` wiring files and `storage.ts` connect adapters.
- To swap an adapter, change the one wiring line. Nothing in `packages/features` should change.

## Copilot SDK

- The SDK stays external in the production build (`apps/web/vite.config.ts`) because it resolves its runtime package at run time. It is a dependency of `apps/web` and of the root package.
- Models: the adapters take no environment variables. Use `PREFERRED` in `packages/agents/src/copilot/model.ts` for typed answers and `PREFERRED_FOR_CODE` in `packages/agents/src/build-demo/agent.ts` for prototypes. The runtime's automatic choice returns placeholder JSON for the graph prompts, so keep an explicit model.
- Accounts: every session and call names its account and carries its token. Never fall back to another account, never log or store a token, and never stop `gh` part way or put a time limit on it: that can lose the person's sign-in. Only a refused token (401) is an expired sign-in; `gh` also reports `timeout` when it is merely slow.

## Adding a port

1. Put the type in `packages/contracts/src` and export it from `index.ts`.
2. Implement it in an adapter package.
3. Take it as an argument in the feature's `createXHandlers(...)`.
4. Connect it in an `apps/web/src/*-handlers.ts` file.

## Trying it without Teams

`bun packages/teams-cdp/scripts/fake-teams.ts --port 9333 --play` opens a pretend meeting with the same caption markup. Start the app with `TEAMS_CDP_PORT=9333` and a `DATABASE_PATH` that is not the real one.
