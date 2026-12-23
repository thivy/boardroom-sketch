import { expect, test } from "bun:test";
import { DEFAULT_SETTINGS } from "@app/contracts";
import type {
  ActiveRecording,
  Caption,
  CaptionEvent,
  CaptionSource,
  Gap,
  Occurrence,
  RecordingEvent,
  SessionEnd,
  TranscriptStore,
} from "@app/contracts";
import { createRecorder } from "./recorder";
import { sayThought } from "./thought-handlers";
import { createThoughtSource } from "./thought-source";

const MEETING = { id: "19:meeting_a", title: "Q3 launch review" };
const FAST = { giveUpMs: 80, retryMs: 5, saveRetryMs: 5, tickMs: 1_000, asleepMs: 60_000 };

/** A Teams that can be unplugged, and a store that can be broken. */
function setUp(input?: CaptionSource) {
  let push: ((event: CaptionEvent) => void) | undefined;
  let hangUp: (() => void) | undefined;
  const teams = { reachable: true, meetingOpen: true, watched: 0 };

  const source: CaptionSource = {
    async listMeetings() {
      if (!teams.reachable) throw new Error("Teams is not reachable");
      return teams.meetingOpen ? [MEETING] : [];
    },
    async watch(_id, signal) {
      if (!teams.reachable) throw new Error("Teams is not reachable");
      teams.watched++;
      const queue: (CaptionEvent | "end")[] = [];
      let wake: (() => void) | undefined;
      const add = (event: CaptionEvent | "end") => (queue.push(event), wake?.());
      push = add;
      hangUp = () => add("end");
      signal.addEventListener("abort", () => add("end"), { once: true });
      return (async function* () {
        while (true) {
          const next = queue.shift();
          if (next === "end") return;
          if (next) yield next;
          else await new Promise<void>((resolve) => (wake = resolve));
        }
      })();
    },
  };

  const db = {
    broken: false,
    lines: new Map<string, string>(),
    gaps: [] as Gap[],
    ended: undefined as SessionEnd | undefined,
  };
  const session = {
    id: 1,
    meetingId: MEETING.id,
    occurrenceId: 1,
    startedAt: Date.now(),
    endedAt: null,
    endReason: null,
    captionCount: 0,
  };
  const store = {
    startSession: async () => session,
    saveCaption: async (_id: number, caption: Caption) => {
      if (db.broken) throw new Error("The disk is full");
      db.lines.set(caption.id, caption.text);
    },
    endSession: async (_id: number, _at: number, reason: SessionEnd) => void (db.ended = reason),
    openGap: async (sessionId: number, kind: Gap["kind"], startedAt: number) => {
      const gap = { id: db.gaps.length + 1, sessionId, kind, startedAt, endedAt: null };
      db.gaps.push(gap);
      return gap;
    },
    closeGap: async (id: number, at: number) => void (db.gaps[id - 1].endedAt = at),
    getOccurrence: async () => ({ occurrence: {} as Occurrence, captions: [], gaps: [] }),
  } as unknown as TranscriptStore;

  const recorder = createRecorder(() => input ?? source, store, [], FAST);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 15));
  const say = async (id: string, text: string, flags: object = {}) => {
    const caption = { id, speaker: "Dana", speakerId: "dana", text, at: Date.now() };
    push!({ type: "caption", caption, ...flags });
    await settle();
  };
  const saved = () => [...db.lines.values()];
  return { teams, db, recorder, say, saved, settle, hangUp: () => hangUp!() };
}

test("a late dictation result cannot write into a paused, finished or different session", async () => {
  const thoughts = createThoughtSource();
  const { recorder, saved, settle } = setUp(thoughts.source);
  const { id } = thoughts.begin("Test thoughts");
  const { session } = await recorder.start(id, "thought");
  const say = (text: string, sessionId = session.id) =>
    sayThought(
      new Request("http://localhost/api/captions/say", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, meetingId: id, sessionId }),
      }),
      thoughts,
      recorder,
      { get: async () => DEFAULT_SETTINGS, update: async () => DEFAULT_SETTINGS },
    );
  expect((await say("Let's meet on Monday")).status).toBe(200);
  await settle();
  recorder.pause(id);
  expect((await say("Private aside")).status).toBe(409);
  recorder.resume(id);
  expect((await say("Earlier session", session.id + 1)).status).toBe(409);
  await recorder.stop(id);
  expect((await say("After finish")).status).toBe(409);
  expect(recorder.active()).toEqual([]);
  expect(saved()).toEqual(["Let's meet on Monday"]);
});

test("words said before Start are never saved, even when their line goes on", async () => {
  const { recorder, say, saved } = setUp();
  await recorder.start(MEETING.id);
  await say("a", "this was private", { alreadyShown: true });
  await say("b", "so was this but then", { alreadyShown: true });
  await say("b", "so was this but then we started recording");
  await say("c", "hello everyone");
  expect(saved()).toEqual(["we started recording", "hello everyone"]);
});

test("nothing said during a pause is saved, and the pause is written down", async () => {
  const { recorder, say, saved, db, settle } = setUp();
  await recorder.start(MEETING.id);
  await say("a", "let's talk about the launch");
  recorder.pause(MEETING.id);
  await say("a", "let's talk about the launch salaries first");
  await say("b", "she earns too much");
  recorder.resume(MEETING.id);
  await say("b", "she earns too much right back to the launch");
  await settle();
  expect(saved()).toEqual(["let's talk about the launch", "right back to the launch"]);
  expect(db.gaps).toMatchObject([{ kind: "paused", endedAt: expect.any(Number) }]);
});

test("after a lost connection, missed lines are kept and repeated ones are not", async () => {
  const { recorder, say, saved, hangUp, teams, settle, db } = setUp();
  await recorder.start(MEETING.id);
  await say("a", "we ship on the ninth");
  await say("b", "are we sure");
  hangUp();
  await settle();
  expect(teams.watched).toBe(2);
  await say("x1", "We ship on the ninth.", { alreadyShown: true });
  await say("x2", "are we sure about that", { alreadyShown: true });
  await say("x3", "yes I checked", { alreadyShown: true });
  expect(saved()).toEqual(["we ship on the ninth", "are we sure about that", "yes I checked"]);
  expect(db.gaps).toMatchObject([{ kind: "lost" }]);
});

test("a connection lost during a pause does not bring back what was said in it", async () => {
  const { recorder, say, saved, hangUp, settle } = setUp();
  await recorder.start(MEETING.id);
  await say("a", "back in a minute");
  recorder.pause(MEETING.id);
  hangUp();
  await settle();
  recorder.resume(MEETING.id);
  await say("x1", "back in a minute", { alreadyShown: true });
  await say("x2", "the secret part", { alreadyShown: true });
  await say("x3", "welcome back");
  expect(saved()).toEqual(["back in a minute", "welcome back"]);
});

test("a removed line does not come back while Teams still shows it", async () => {
  const { recorder, say, db, hangUp, settle } = setUp();
  await recorder.start(MEETING.id);
  await say("a", "that should not have been said");
  recorder.forget(1, "a");
  db.lines.clear();
  await say("a", "that should not have been said at all");
  hangUp();
  await settle();
  await say("x1", "that should not have been said at all", { alreadyShown: true });
  expect([...db.lines]).toEqual([]);
});

test("the end of a meeting, a lost connection and Stop are told apart", async () => {
  const ended = setUp();
  await ended.recorder.start(MEETING.id);
  ended.teams.meetingOpen = false;
  ended.hangUp();
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(ended.db.ended).toBe("ended");

  const lost = setUp();
  await lost.recorder.start(MEETING.id);
  lost.teams.reachable = false;
  lost.hangUp();
  await lost.settle();
  expect(lost.recorder.active()).toMatchObject([{ state: "reconnecting" }]);
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(lost.db.ended).toBe("lost");

  const stopped = setUp();
  await stopped.recorder.start(MEETING.id);
  await stopped.recorder.stop(MEETING.id);
  expect(stopped.db.ended).toBe("stopped");
});

test("a line that cannot be saved says so, and is saved once it can be", async () => {
  const { recorder, say, saved, db, settle } = setUp();
  await recorder.start(MEETING.id);
  const events: RecordingEvent[] = [];
  let opened: ActiveRecording | undefined;
  await recorder.subscribe(
    MEETING.id,
    (recording) => (opened = recording),
    (event) => events.push(event),
  );
  expect(opened).toMatchObject({ state: "recording", unsaved: 0 });

  db.broken = true;
  await say("a", "write this down");
  expect(recorder.active()).toMatchObject([{ unsaved: 1 }]);
  expect(events.find((event) => event.type === "caption")).toMatchObject({ saved: false });
  db.broken = false;
  await settle();
  expect(recorder.active()).toMatchObject([{ unsaved: 0 }]);
  expect(events.findLast((event) => event.type === "caption")).toMatchObject({ saved: true });
  expect(saved()).toEqual(["write this down"]);
});
