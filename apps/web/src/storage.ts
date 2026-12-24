import {
  chatsSqlite,
  graphSqlite,
  housekeepingSqlite,
  librarySqlite,
  openDatabase,
  pipelineLogSqlite,
  pocsSqlite,
  seriesSqlite,
  settingsSqlite,
  transcriptsSqlite,
  visualNotesSqlite,
  workspacesSqlite,
} from "@app/storage-sqlite";

// The one SQLite file the app's stores share. Swap a store here to keep that data somewhere else.
export const database = openDatabase();
export const transcriptStore = transcriptsSqlite(database);
export const graphStore = graphSqlite(database);
export const pipelineLog = pipelineLogSqlite(database);
export const settingsStore = settingsSqlite(database);
export const workspaceStore = workspacesSqlite(database);
export const visualNoteStore = visualNotesSqlite(database);
export const chatStore = chatsSqlite(database);
export const pocStore = pocsSqlite(database);
export const seriesStore = seriesSqlite(database);
export const libraryStore = librarySqlite(database, transcriptStore);
export const housekeeping = housekeepingSqlite(database);
