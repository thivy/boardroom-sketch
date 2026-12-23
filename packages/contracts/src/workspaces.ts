/** A place where people keep meetings that belong together. */
export type Workspace = {
  id: number;
  title: string;
  createdAt: number;
  updatedAt: number;
  /** The occurrences in it, most recently added first. */
  occurrenceIds: number[];
};

/** Where workspaces are kept. */
export interface WorkspaceStore {
  /** Every workspace, the most recently changed first. */
  list(): Promise<Workspace[]>;
  get(id: number): Promise<Workspace | undefined>;
  create(title: string): Promise<Workspace>;
  /** Returns the changed workspace, or undefined when there is none with this id. */
  rename(id: number, title: string): Promise<Workspace | undefined>;
  /** Removes the workspace; the meetings in it stay. */
  remove(id: number): Promise<void>;
  addMeeting(id: number, occurrenceId: number): Promise<Workspace | undefined>;
  removeMeeting(id: number, occurrenceId: number): Promise<Workspace | undefined>;
}
