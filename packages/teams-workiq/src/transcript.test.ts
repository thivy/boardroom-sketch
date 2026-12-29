import { expect, spyOn, test } from "bun:test";
import { transcript } from "@app/teams-workiq/transcript";
import { MeetingNotFound, TranscriptUnavailable, WorkIqError } from "@app/teams-workiq/mcp";

test("Calendar retries an unrecognized invite with its organizer and thread, never a permission denial", async () => {
  const context = encodeURIComponent(JSON.stringify({ Oid: "organizer", Tid: "tenant" }));
  const targets: unknown[] = [];
  let denied = true;
  const watch = transcript(
    { id: "user", account: "ada@example.org" },
    {
      id: "event:one",
      eventId: "one",
      joinUrl: `https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=${context}`,
    },
    async () => ({
      close: async () => {},
      async call(name, args) {
        if (name === "fetch") return { body: { content: "Meeting ID: 123 456 789 Passcode: old" } };
        if (name === "create_entity") {
          targets.push(args.jsonBody);
          if (denied) throw new WorkIqError("Access denied.", 403);
          if (targets.length === 2) throw new MeetingNotFound("Check the meeting.");
          return { id: "fixture" };
        }
        return { payloads: [] };
      },
    }),
  );
  const controller = new AbortController();
  await expect(watch(controller.signal, Date.now())).rejects.toThrow("Access denied.");
  expect(targets).toHaveLength(1);
  denied = false;
  const stream = await watch(controller.signal, Date.now());
  controller.abort();
  await stream[Symbol.asyncIterator]().next();
  expect(targets[2]).toMatchObject({
    chatInfo: { threadId: "19:meeting_abc@thread.v2" },
    meetingInfo: { organizer: { user: { id: "organizer", tenantId: "tenant" } } },
  });
});

test("forward-only Work IQ windows recover delayed speech once and respect Start and Resume", async () => {
  const now = Date.now();
  const spoken = [
    { ago: 275000, text: "Before Start" },
    { ago: 200000, text: "Earlier" },
    { ago: 20000, text: "Delayed" },
    { ago: 15000, text: "New arrival" },
    { ago: 10000, text: "During pause" },
    { ago: 2000, text: "Resumed" },
  ];
  let reads = 0;
  const watch = transcript(
    { id: "user", account: "ada@example.org" },
    { id: "12345678", passcode: "sample" },
    async () => ({
      async call(name, args) {
        if (name !== "do_action") return { id: "subscription" };
        const body = args.jsonBody as { seedDateTime: string; rangeInSec: number };
        const from = Date.parse(body.seedDateTime);
        const available = spoken.slice(0, [3, 4, 6][reads++]);
        return {
          payloads: available
            .filter(({ ago }) => now - ago >= from && now - ago < from + body.rangeInSec * 1000)
            .map(({ ago, text }) => ({
              audioCaptureDateTime: new Date(now - ago).toISOString(),
              text,
            })),
        };
      },
      close: async () => {},
    }),
  );
  const read = async (since: number, count: number) => {
    const feed = await watch(AbortSignal.timeout(500), since);
    const words: string[] = [];
    for await (const event of feed) {
      if (event.type === "caption") words.push(event.caption.text);
      if (words.length === count) break;
    }
    return words;
  };
  expect(await read(now - 240000, 2)).toEqual(["Earlier", "Delayed"]);
  expect(await read(now - 240000, 1)).toEqual(["New arrival"]);
  expect(await read(now - 5000, 1)).toEqual(["Resumed"]);
});

test("an empty first CLI window waits for speech only when the subscription is running", async () => {
  const controller = new AbortController();
  let status = "stopped";
  const calls: string[] = [];
  const watch = transcript(
    { id: "user", account: "ada@example.org" },
    { id: "12345678", passcode: "sample" },
    async () => ({
      async call(name) {
        calls.push(name);
        if (name === "do_action") throw new TranscriptUnavailable("No transcript yet.");
        if (name === "fetch") return { activities: { transcript: { status } } };
        return { id: "subscription" };
      },
      close: async () => {},
    }),
  );
  await expect(watch(controller.signal, Date.now())).rejects.toThrow("No transcript yet.");
  status = "running";
  const feed = await watch(controller.signal, Date.now());
  const next = feed[Symbol.asyncIterator]().next();
  controller.abort();
  expect((await next).done).toBe(true);
  expect(calls).toEqual([
    "create_entity",
    "do_action",
    "fetch",
    "delete_entity",
    "create_entity",
    "do_action",
    "fetch",
    "delete_entity",
  ]);
});

test("CLI access denied before the first read releases the subscription instead of starting an empty capture", async () => {
  const calls: string[] = [];
  const watch = transcript(
    { id: "user", account: "ada@example.org" },
    { id: "12345678", passcode: "sample" },
    async () => ({
      async call(name) {
        calls.push(name);
        if (name === "do_action") throw new WorkIqError("Access denied.", 403);
        return { id: "subscription" };
      },
      close: async () => {
        calls.push("close");
      },
    }),
  );
  await expect(watch(new AbortController().signal, Date.now())).rejects.toThrow("Access denied.");
  expect(calls).toEqual(["create_entity", "do_action", "delete_entity", "close"]);
});

test("a new stream merges paged recovery with repeated replies, excludes paused speech and releases subscriptions", async () => {
  const start = Math.floor(Date.now() / 1000) * 1000;
  const row = (offset: number, text: string) => ({
    audioCaptureTime: new Date(start + offset).toISOString(),
    speaker: { user: { displayName: "Dana" } },
    text,
  });
  const events =
    [row(100, "private"), row(1100, "Yes"), row(1300, "Yes")]
      .map(
        (transcriptData) =>
          `event: segment\ndata: ${JSON.stringify({ liveCaptionDataV2: { transcriptData } })}\n\n`,
      )
      .join("") +
    `event: segment\ndata: ${JSON.stringify({ audioCaptureDateTime: new Date(start + 2000).toISOString(), text: "Next item", speaker: { user: { displayName: "Dana" } } })}\n\n`;
  const network: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(network, "fetch").mockImplementation(
    async () =>
      new Response(`: heartbeat\n\n${events}event: terminated\ndata: {}\n\n`, {
        headers: { "content-type": "text/event-stream" },
      }),
  );
  const calls: string[] = [];
  const watch = transcript(
    { id: "user", account: "ada@example.org", token: async () => "fixture" },
    { id: "12345678", passcode: "sample" },
    async () => ({
      async call(name, args) {
        calls.push(name);
        if (name === "create_entity")
          return {
            id: "sample",
            activities: { transcript: { transport: { url: "/mcp/streams?t=fixture" } } },
          };
        if (name === "do_action") {
          if (String(args.actionUrl).endsWith("?skipToken=a%2Bb")) return { payloads: [] };
          return {
            payloads: [
              {
                text: "Yes",
                speaker: { user: { displayName: "Dana" } },
                audioCaptureDateTime: new Date(start + 1000).toISOString(),
              },
            ],
            nextLink: "a+b",
          };
        }
        return null;
      },
      close: async () => {},
    }),
  );
  try {
    const first = await watch(new AbortController().signal, start);
    for await (const event of first) if (event.type === "caption") break;
    const resumed = await watch(new AbortController().signal, start + 500);
    const lines: string[] = [];
    for await (const event of resumed)
      lines.push(event.type === "caption" ? event.caption.text : event.type);
    expect(lines).toEqual(["Yes", "Yes", "Next item", "ended"]);
    expect(calls).toEqual([
      "create_entity",
      "delete_entity",
      "create_entity",
      "do_action",
      "do_action",
      "delete_entity",
    ]);
  } finally {
    fetch.mockRestore();
  }
});
