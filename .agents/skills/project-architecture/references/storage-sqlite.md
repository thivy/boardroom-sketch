# Storage with SQLite

`packages/storage-sqlite` owns the one SQLite file the whole app shares. It implements every store port from `packages/contracts`.

## Runtime

- It uses Bun's built-in `bun:sqlite` with no external database driver. Run the app and its server with Bun (`bun run dev`, `bun run start`, or the desktop sidecar).
- `openDatabase()` opens the file: `DATABASE_PATH`, then `TRANSCRIPTS_DB` (the older name), then `./data/transcripts.db`.
- **Set `DATABASE_PATH` before running anything by hand.** Without it a script or server opens, and migrates, the person's real meetings. Check that the path is not empty.
- Open the shared stores once, in `apps/web/src/storage.ts`.
- The package has the same import limits as the other adapters (see [ports-and-adapters.md](ports-and-adapters.md)).

## Adding a store

1. Add the port to `packages/contracts/src` and export it.
2. Add `packages/storage-sqlite/src/<name>.ts` that exports `<name>Sqlite(db: Database)`, typed from `bun:sqlite`.
3. Give it a `Migration` with its own `module` name and call `migrate(db, migration)` first. Each module has its own version track in `schema_versions`.
4. Append a step to change a schema. Never edit a step that has shipped. A step may never lose a recording, a transcript or a graph; `storage.test.ts` checks that for the ones there are.
5. Export it from `src/index.ts` and open it in `apps/web/src/storage.ts`.

## Large stores

A small store stays in one file (`settings.ts`, `visual-notes.ts`, `transcripts.ts`). Split a store once it grows past a few hundred lines, the way `graph` is split: `graph.ts` only composes.

- `graph-queries.ts`: how the graph is read.
- `graph-commands.ts`: how it is changed, and the log.
- `graph-statements.ts`: every prepared statement, and the transaction helper.
- `graph-rules.ts`: row types and checks that need no database.
- `graph-versions.ts`: versions of a graph, and what is carried from one to the next.

Two stores read or write across the others: `library.ts` (the sketchbook, search, my actions) only reads, and `housekeeping.ts` does what crosses stores, such as regrouping recordings and purging deleted meetings.

Every change to the graph runs in one transaction and is written to `graph_ops` with enough detail to rebuild the graph from the log alone.
