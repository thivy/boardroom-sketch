export const NOTE_CATEGORIES = ["Whiteboard", "Sticky notes", "Sketch", "Other"] as const;

/** Fractions of the original, upright image, before any view transform. */
export type NoteRect = { x: number; y: number; w: number; h: number };

export const BOARD_MARKS = [
  "text",
  "rectangle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  "illustration",
] as const;
export type BoardMark = NoteRect & {
  id: string;
  type: (typeof BOARD_MARKS)[number];
  text: string;
  stroke: string;
  fill: string;
  angle: number;
  /** Path vertices relative to this mark, not to the whole photo. */
  points: { x: number; y: number }[];
};

export type NotePhoto = {
  id: string;
  caption: string;
  width: number;
  height: number;
  warnings: (NoteRect & { message: string })[];
  analysedAt?: number;
  model?: string;
  detection?: "post-its" | "drawing" | "none";
  marks?: BoardMark[];
  analysis?: "running" | "account" | "model" | "schema" | "failed";
};

/** Older captures predate paper detection and keep their original annotations. */
export type StickyPaper = { paper?: string; angle?: number };

export type NotePin = NoteRect &
  StickyPaper & {
    id: string;
    photoId: string;
    text: string;
    votes: number;
    state: "open" | "resolved" | "parked";
    origin: "human" | "model";
    next: string[];
  };

export type NoteLink = {
  pinId: string | null;
  target:
    | { occurrenceId: number; sessionId?: number; captionId?: string }
    | { noteId: string; pinId: string };
  dismissed: boolean;
};

export type BoardCard = NoteRect &
  StickyPaper & {
    id: string;
    photoId: string;
    pinId: string | null;
    text: string;
    next: string[];
  };

export type VisualNote = {
  id: string;
  revision: number;
  createdAt: number;
  title: string;
  /** The initial filename may be replaced once by a photo reading. */
  autoTitle?: boolean;
  date: string;
  category: (typeof NOTE_CATEGORIES)[number];
  tags: string[];
  confidential: boolean;
  restricted?: boolean;
  photos: NotePhoto[];
  pins: NotePin[];
  links: NoteLink[];
  insights: { text: string; pinIds: string[]; stale: boolean }[];
  cards: BoardCard[];
  retired: (NoteRect & { photoId: string })[];
};

export type NoteChanges = Partial<Omit<VisualNote, "id" | "createdAt" | "revision">>;
export type NoteImage = { id: string; data: string; thumbnail: string };

export type VisualScene = {
  revision: number;
  scene: string;
  /** Source pin and mark IDs, including shapes deleted on the drawing. */
  pinIds: string[];
};

export interface VisualSceneStore {
  scene(photoId: string): Promise<VisualScene | null | undefined>;
  saveScene(photoId: string, change: VisualScene): Promise<number | undefined>;
}

export function noteSessions(note: Pick<VisualNote, "links">) {
  return new Set(
    note.links.flatMap(({ target, dismissed }) =>
      !dismissed && "occurrenceId" in target ? [target.occurrenceId] : [],
    ),
  );
}

export interface VisualNoteStore {
  list(): Promise<VisualNote[]>;
  get(id: string): Promise<VisualNote | undefined>;
  image(id: string, thumbnail: boolean): Promise<Uint8Array | undefined>;
  save(note: VisualNote, images: NoteImage[]): Promise<VisualNote | undefined>;
  remove(id: string): Promise<void>;
}
