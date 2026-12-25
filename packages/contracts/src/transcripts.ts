import type { Caption, Meeting } from "./captions";

/** Why a recording ended. `interrupted`: the app or the computer stopped before it could be closed. */
export const SESSION_ENDS = ["stopped", "ended", "lost", "interrupted"] as const;
export type SessionEnd = (typeof SESSION_ENDS)[number];

/** One recording: from Start to Stop, or until the meeting goes away. */
export type StoredSession = {
  id: number;
  meetingId: string;
  occurrenceId: number;
  /** Epoch milliseconds. */
  startedAt: number;
  /** Epoch milliseconds; null while the session is still being recorded. */
  endedAt: number | null;
  endReason: SessionEnd | null;
  captionCount: number;
};

/** A stretch of a recording with nothing in it, and why, so nobody takes the transcript for complete. */
export const GAP_KINDS = ["paused", "captions_off", "lost", "asleep"] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export type Gap = {
  id: number;
  sessionId: number;
  kind: GapKind;
  startedAt: number;
  /** Null while it is still going on. */
  endedAt: number | null;
};

/** `thought`: one person talking or typing an idea through, with no meeting behind it. */
export type OccurrenceKind = "meeting" | "thought";

export type OccurrenceSpeaker = { key: string; name: string; lines: number };

/**
 * One sitting of a meeting. A weekly meeting keeps one Teams id, so its `meetingId` names the series
 * and each week is an occurrence of it. Stopping and starting again in one sitting stays in one.
 */
export type Occurrence = {
  id: number;
  meetingId: string;
  kind: OccurrenceKind;
  /** The person's own title when they gave one, otherwise the meeting's. */
  title: string;
  startedAt: number;
  /** Null while one of its recordings is running. */
  endedAt: number | null;
  captionCount: number;
  /** Nothing is built from it unless somebody asks. */
  confidential: boolean;
  /** Oldest first. */
  sessions: StoredSession[];
  /** In the order they first spoke. */
  speakers: OccurrenceSpeaker[];
};

/** A line within an occurrence, which can hold several recordings. */
export type OccurrenceCaption = Caption & { sessionId: number; startedAt: number };

export type OccurrenceTranscript = {
  occurrence: Occurrence;
  /** In the order they were said. */
  captions: OccurrenceCaption[];
  gaps: Gap[];
};

export type SessionTranscript = {
  session: StoredSession;
  meeting: Meeting;
  captions: Caption[];
};

/** A new recording joins the last occurrence of its meeting when it starts within this long of its end. */
export const SAME_SITTING_MS = 4 * 60 * 60 * 1000;

/**
 * Where transcripts are kept. The captions feature depends only on this port; an adapter
 * (today `@app/storage-sqlite`) implements it.
 */
export interface TranscriptStore {
  /** Starts a session in the right occurrence; the meeting is created or its title refreshed. */
  startSession(meeting: Meeting, at: number, kind?: OccurrenceKind): Promise<StoredSession>;

  /** Inserts a caption line, or updates its text when `caption.id` was already saved in this session. */
  saveCaption(sessionId: number, caption: Caption): Promise<void>;

  endSession(sessionId: number, at: number, reason: SessionEnd): Promise<void>;

  openGap(sessionId: number, kind: GapKind, at: number): Promise<Gap>;
  closeGap(gapId: number, at: number): Promise<void>;

  /** Every occurrence that has not been deleted, most recent first. */
  listOccurrences(filter?: { meetingId?: string }): Promise<Occurrence[]>;
  getOccurrence(id: number): Promise<OccurrenceTranscript | undefined>;
  updateOccurrence(
    id: number,
    changes: { title?: string; confidential?: boolean },
  ): Promise<Occurrence | undefined>;

  /** The session's captions in the order they first appeared. */
  getSession(sessionId: number): Promise<SessionTranscript | undefined>;
}

export type RecordingState = "recording" | "paused" | "reconnecting";

/** A recording that is running on the server right now. */
export type ActiveRecording = {
  meetingId: string;
  title: string;
  kind: OccurrenceKind;
  session: StoredSession;
  state: RecordingState;
  /** Whether live captions are switched on, once the source has said. */
  captionsVisible?: boolean;
  /** Lines on screen that are not saved yet; above zero, saving is failing or behind. */
  unsaved: number;
  /** When the last caption arrived. */
  lastCaptionAt?: number;
};

/** What somebody following a running recording is told. */
export type RecordingEvent =
  /** `saved: false`: the line is on screen but not in the database yet; the same line comes again once it is. */
  | { type: "caption"; caption: OccurrenceCaption; saved: boolean }
  | { type: "state"; recording: ActiveRecording }
  | { type: "gap"; gap: Gap }
  | { type: "removed"; captionId: string }
  | { type: "closed"; reason: SessionEnd; at: number };

/**
 * Something that follows recordings as they happen, such as the graph pipeline. Observers are told
 * only after a caption is saved, and a failing observer never disturbs the recording.
 */
export interface RecordingObserver {
  /** A caption line was saved; it is called again as the line's text grows. */
  caption(recording: ActiveRecording, caption: Caption): void;
  /** The recording ended: it was stopped, or the meeting went away. */
  ended(recording: ActiveRecording): void;
  /** Somebody removed a line; anything held in memory about it has to go too. */
  removed?(sessionId: number, captionId: string): void;
}

/** What goes when a line is removed, so the person can be told before it happens. */
export type RemovalPreview = {
  text: string;
  speaker: string;
  /** Titles of the graph items built from the line. */
  items: string[];
  pocs: { id: number; title: string }[];
  /** Whether a chat about this occurrence exists; it may repeat the line, so it goes too. */
  chat: boolean;
};

/** Work that crosses stores: moving, removing and deleting whole parts of a meeting. */
export interface Housekeeping {
  /** Starts a new occurrence at this recording; the ones before it stay where they are. */
  split(sessionId: number): Promise<number>;
  /** Folds an occurrence into the one before it in its series. Returns the one that is left. */
  join(occurrenceId: number): Promise<number>;

  /** The occurrence a recording belongs to. */
  occurrenceOf(sessionId: number): Promise<number | undefined>;
  previewRemoval(sessionId: number, captionId: string): Promise<RemovalPreview | undefined>;
  /** Removes a line and everything built from it. Returns the occurrence it was in. */
  removeLine(
    sessionId: number,
    captionId: string,
    options: { pocs: boolean },
  ): Promise<number | undefined>;

  /** Hides an occurrence; it can be brought back until it is purged. */
  deleteOccurrence(id: number): Promise<void>;
  restoreOccurrence(id: number): Promise<void>;
  /** Deletes for good what was hidden before `before`. */
  purgeDeleted(before: number): Promise<number>;
}

/** One person speaking, from their first caption line to the last, ended by another speaker or by silence. */
export type Turn = {
  id: string;
  sessionId: number;
  speakerId: string;
  speaker: string;
  /** The caption lines in order, with the text each had when the turn ended. */
  lines: { id: string; text: string }[];
  startedAt: number;
  endedAt: number;
};
