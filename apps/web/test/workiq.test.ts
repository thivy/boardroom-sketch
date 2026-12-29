import { expect, test } from "bun:test";
import { teamsWorkIq } from "@app/teams-workiq";
import { createCaptionHandlers } from "@app/features/captions/server";
import {
  openDatabase,
  transcriptsSqlite,
  settingsSqlite,
  housekeepingSqlite,
} from "@app/storage-sqlite";

test("calendar keeps five recent Teams meetings newest first alongside a current and future recurrence", async () => {
  const hour = 3600000;
  const now = Date.now();
  const stamp = (offset: number) => ({
    dateTime: new Date(now + offset * hour).toISOString().replace("Z", "0000"),
    timeZone: "UTC",
  });
  const event = (subject: string, offset: number) => ({
    subject,
    start: stamp(offset),
    end: stamp(offset + 1),
    onlineMeeting: { joinUrl: "https://teams.microsoft.com/meet/123456789?p=sample-passcode" },
  });
  const current = event("Current", -0.5);
  const source = teamsWorkIq(async (identity) => ({
    async call(_, args) {
      if (!identity.id) return { id: crypto.randomUUID(), userPrincipalName: "ada@example.org" };
      const url = new URL(String(args.entityUrls), "https://example.org");
      const from = Date.parse(url.searchParams.get("startDateTime")!);
      const to = Date.parse(url.searchParams.get("endDateTime")!);
      const events = [
        event("Next", 1),
        current,
        { ...event("Cancelled", -2), isCancelled: true },
        { ...event("Not a Teams meeting", -3), onlineMeeting: null },
        ...[6, 2, 1, 4, 5, 3].map((day) => event(`Day ${day}`, -day * 24)),
      ];
      return {
        value: events.filter(
          (e) => Date.parse(e.start.dateTime + "Z") < to && Date.parse(e.end.dateTime + "Z") > from,
        ),
      };
    },
    close: async () => {},
  }));
  const signal = new AbortController().signal;
  await source.connect({ action: "cli" }, signal);
  const meetings = await source.calendar(signal);
  expect(meetings.map((m) => m.title)).toEqual([
    "Current",
    "Day 1",
    "Day 2",
    "Day 3",
    "Day 4",
    "Day 5",
    "Next",
  ]);
  expect(meetings.filter((m) => m.period === "recent")).toHaveLength(5);
  expect(meetings[1].startsAt).toBe(now - 24 * hour);
  expect(source.resolve(meetings[0].id).meeting.title).toBe("Current");
});

test("calendar and pasted links use the same join details even when the invite shows a different passcode", async () => {
  const signal = new AbortController().signal;
  const link = "https://teams.microsoft.com/meet/123456789?source=mail&p=link%2Dcode";
  const targets: unknown[] = [];
  const now = Date.now();
  const source = teamsWorkIq(async (identity) => ({
    close: async () => {},
    async call(name, args) {
      if (!identity.id) return { id: crypto.randomUUID(), userPrincipalName: "ada@example.org" };
      if (name === "create_entity") {
        targets.push(args.jsonBody);
        return { id: "fixture" };
      }
      if (name === "delete_entity") return null;
      if (name === "do_action") return { payloads: [] };
      if (String(args.entityUrls).startsWith("/me/events/"))
        return {
          body: {
            content: `<a href="${link.replace("&", "&amp;")}">Join</a><br>Meeting ID: 123 456 789<br>Passcode: printed-code`,
          },
        };
      return {
        value: [
          {
            id: "calendar-event",
            subject: "Planning",
            start: { dateTime: new Date(now - 60000).toISOString() },
            end: { dateTime: new Date(now + 60000).toISOString() },
            onlineMeeting: {
              joinUrl:
                "https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7B%22Tid%22%3A%22tenant%22%2C%22Oid%22%3A%22organizer%22%7D",
            },
          },
        ],
      };
    },
  }));
  await source.connect({ action: "cli" }, signal);
  const [calendar] = await source.calendar(signal);
  const manual = source.manual(link, "");
  for (const meeting of [calendar, manual]) {
    const controller = new AbortController();
    const stream = await source.resolve(meeting.id).watch(controller.signal, now);
    controller.abort();
    await stream[Symbol.asyncIterator]().next();
  }
  expect(targets[1]).toMatchObject({
    meetingInfo: { joinMeetingId: "123456789", passcode: "link-code" },
  });
  expect(targets[0]).toEqual(targets[1]);
});

test("calendar lists older Teams links and resolves the selected invitation only at capture", async () => {
  const signal = new AbortController().signal;
  const now = Date.now();
  const reads: string[] = [];
  const targets: unknown[] = [];
  const source = teamsWorkIq(async (identity) => ({
    async call(name, args) {
      if (!identity.id) return { id: crypto.randomUUID(), userPrincipalName: "ada@example.org" };
      if (name === "create_entity") {
        targets.push(args.jsonBody);
        return { id: "fixture" };
      }
      if (name === "do_action") return { payloads: [] };
      if (name === "delete_entity") return null;
      const url = String(args.entityUrls);
      reads.push(url);
      if (url.startsWith("/me/events/"))
        return {
          body: {
            content: url.includes("first")
              ? "<b>Meeting ID:</b>&nbsp;123 456 789<br>Passcode: test-code"
              : "No numeric ID",
          },
        };
      const context = encodeURIComponent(JSON.stringify({ Oid: "organizer", Tid: "tenant" }));
      return {
        value: ["first", "second"].map((id) => ({
          id,
          subject: id,
          organizer: { emailAddress: { name: "Dana" } },
          start: { dateTime: new Date(now + 60000).toISOString() },
          end: { dateTime: new Date(now + 3600000).toISOString() },
          onlineMeeting: {
            joinUrl: `https://teams.microsoft.com/l/meetup-join/19%3ameeting_${id}%40thread.v2/0?context=${context}`,
          },
        })),
      };
    },
    close: async () => {},
  }));
  await source.connect({ action: "cli" }, signal);
  const meetings = await source.calendar(signal);
  expect(reads.every((path) => path.startsWith("/me/calendarView?"))).toBe(true);
  expect(meetings.map((m) => m.title)).toEqual(["first", "second"]);
  expect(meetings[0].organizer).toBe("Dana");
  expect(JSON.stringify(meetings)).not.toContain("meetup-join");
  for (const meeting of meetings) {
    const controller = new AbortController();
    const stream = await source.resolve(meeting.id).watch(controller.signal, Date.now());
    controller.abort();
    await stream[Symbol.asyncIterator]().next();
  }
  expect(targets[0]).toMatchObject({
    meetingInfo: { joinMeetingId: "123456789", passcode: "test-code" },
  });
  expect(targets[1]).toMatchObject({
    meetingInfo: { organizer: { user: { id: "organizer", tenantId: "tenant" } } },
    chatInfo: { threadId: "19:meeting_second@thread.v2" },
  });
});

test("a local CLI account can capture an approved meeting without returning join details to the browser", async () => {
  const db = openDatabase({ path: ":memory:" });
  const store = transcriptsSqlite(db);
  const account = "ada@example.org";
  const id = crypto.randomUUID();
  const calls: string[] = [];
  const actions: unknown[] = [];
  const heard: string[] = [];
  const source = teamsWorkIq(async (identity) => ({
    close: async () => {},
    async call(name, args) {
      calls.push(name);
      if (name === "fetch" && !identity.id) return { id, userPrincipalName: account };
      expect(identity.account).toBe(account);
      if (name === "fetch")
        return {
          value: [
            {
              subject: "Basket",
              start: { dateTime: new Date(Date.now() - 60000).toISOString() },
              end: { dateTime: new Date(Date.now() + 60000).toISOString() },
              onlineMeeting: {
                joinUrl: "https://teams.microsoft.com/meet/123456789?p=sample-passcode",
              },
            },
          ],
        };
      if (name === "create_entity") {
        expect(args.jsonBody).toMatchObject({
          userId: id,
          meetingInfo: { joinMeetingId: "123456789", passcode: "sample-passcode" },
        });
        return { id: "subscription" };
      }
      if (name === "do_action") {
        actions.push(args.actionUrl);
        if (actions.length === 1) return { payloads: [], nextLink: "a+b=" };
        const line = {
          audioCaptureDateTime: new Date().toISOString(),
          text: "Hello",
          speaker: { user: { displayName: "Ada" } },
        };
        return {
          payloads: [
            { ...line, text: "Before start", audioCaptureDateTime: "2020-01-01T00:00:00Z" },
            line,
          ],
        };
      }
      expect(args.entityUrl).toEndWith("/subscription");
      return null;
    },
  }));
  const api = createCaptionHandlers({
    source,
    store,
    settings: settingsSqlite(db),
    house: housekeepingSqlite(db),
    observers: [
      {
        caption(_, caption) {
          heard.push(caption.text);
        },
        ended() {},
      },
    ],
  });
  const post = (data: object, host = "localhost") =>
    new Request(`http://${host}/api/captions/discover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  try {
    expect((await api.setup(post({ action: "detect" }, "example.org"))).status).toBe(403);
    expect((await api.setup(post({ action: "cli" }))).status).toBe(200);
    expect(calls).toEqual(["fetch"]);
    const meetings = await (await api.setup(post({ action: "calendar" }))).json();
    expect(JSON.stringify(meetings)).not.toContain("sample-passcode");
    const response = await api.startRecording(post({ meetingId: meetings[0].id }));
    expect(response.status).toBe(200);
    const { session } = await response.json();
    for (let i = 0; !heard.length && i < 50; i++) await Bun.sleep(10);
    expect(heard).toEqual(["Hello"]);
    expect((await api.setup(post({ action: "disconnect" }))).status).toBe(409);
    await api.stopAll();
    const action =
      "/copilot/communications/realtimeActivityFeed/multiActivitySubscriptions/subscription/getArtifacts";
    expect(actions).toEqual([action, `${action}?skipToken=a%2Bb%3D`]);
    expect(calls).toEqual([
      "fetch",
      "fetch",
      "fetch",
      "create_entity",
      "do_action",
      "do_action",
      "delete_entity",
    ]);
    expect(
      (await store.getOccurrence(session.occurrenceId))?.captions.map((line) => line.text),
    ).toEqual(["Hello"]);
    expect((await api.setup(post({ action: "disconnect" }))).status).toBe(200);
    expect(source.status().account).toBeUndefined();
  } finally {
    await api.stopAll();
    db.close();
  }
});
