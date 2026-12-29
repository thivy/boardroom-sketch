/** A Teams meeting that captions can be read from. */
export type Meeting = {
  /** Unique and stable for the meeting, so it tells meetings apart. For Teams it is the meeting thread id, `19:meeting_…@thread.v2`. */
  id: string;
  title: string;
};

export type CalendarMeeting = Meeting & {
  startsAt: number;
  endsAt: number;
  organizer?: string;
  period: "current" | "recent" | "upcoming";
};

/** One closed-caption line. A line keeps its id while Teams extends its text. */
export type Caption = {
  id: string;
  speaker: string;
  /** Stable id of the speaker (for Teams, `8:orgid:<Entra object id>`); empty when the source cannot tell. */
  speakerId: string;
  text: string;
  /** Epoch milliseconds of the last change. */
  at: number;
  /** Epoch milliseconds of the first words, once the line has been saved. */
  startedAt?: number;
};

export type CaptionStatus = {
  /** Whether live captions are switched on in the meeting. */
  captionsVisible: boolean;
};

/** Captions without a speaker id are keyed by name, so one person stays one speaker. */
export const speakerKey = ({ speakerId, speaker }: Pick<Caption, "speakerId" | "speaker">) =>
  speakerId || `name:${speaker}`;

/** A line's identity across a whole occurrence: caption ids are only unique within one recording. */
export const captionKey = (sessionId: number, captionId: string) => `${sessionId}:${captionId}`;

export type CaptionEvent =
  | { type: "ended" }
  | ({ type: "status" } & CaptionStatus)
  | {
      type: "caption";
      caption: Caption;
      /** The line was already on screen when the source attached, so it was said before then. */
      alreadyShown?: boolean;
      /** The source started over part way (a reloaded page, a second window), so this may be a line it already gave under another id. */
      mayRepeat?: boolean;
    };

export class WorkIqSetupError extends Error {}

export type WorkIqStatus = {
  clientId: string;
  tenant: string;
  account?: string;
  mode?: "cli" | "direct";
  pending?: boolean;
  problem?: string;
};

export type WorkIqDetection = {
  version: string;
  account?: string;
  tenant?: string;
  problem?: string;
};

export type WorkIqAction =
  | { action: "detect" }
  | { action: "cli"; account?: string }
  | { action: "direct"; clientId: string; tenant: string }
  | { action: "disconnect" }
  | { action: "calendar" }
  | { action: "manual"; meetingId: string; passcode: string };

export type MeetingSource = {
  resolve(id: string): {
    meeting: Meeting;
    watch(signal: AbortSignal, keepFrom: number): Promise<AsyncIterable<CaptionEvent>>;
  };
};

export type WorkIqSource = MeetingSource & {
  status(): WorkIqStatus;
  detect(signal: AbortSignal): Promise<WorkIqDetection>;
  connect(
    input: Extract<WorkIqAction, { action: "cli" | "direct" }>,
    signal: AbortSignal,
  ): Promise<{ code?: string }>;
  disconnect(): void;
  calendar(signal: AbortSignal): Promise<CalendarMeeting[]>;
  manual(id: string, passcode: string): Meeting;
};

/**
 * Where captions come from. The captions feature depends only on this port; an adapter (today
 * `@app/teams-cdp`) implements it.
 */
export type CaptionSource = MeetingSource | ListedSource;

interface ListedSource {
  /** Meetings that can be read right now. Rejects with a readable message when the source is unreachable. */
  listMeetings(): Promise<Meeting[]>;

  /**
   * Starts reading one meeting. Resolves once attached, so a failure to attach rejects here. The
   * events end when the meeting goes away or `signal` aborts; stopping iteration releases the meeting.
   */
  watch(meetingId: string, signal: AbortSignal): Promise<AsyncIterable<CaptionEvent>>;

  /** Optional: gets the Teams client into a state where it can be read, for example restarting it. */
  prepare?(): Promise<void>;

  /** Whether `prepare` can work on this computer; when it cannot, the app offers another way in. */
  canPrepare?: boolean;

  /**
   * Optional: the windows the source can see, as short labels. It explains why a meeting was not found,
   * for example because its window is not exposed or is titled differently from what was expected.
   */
  listWindows?(): Promise<string[]>;
}
