import { fakeCopilot, restoreCopilot, type FakeRequest } from "@app/agents/testing";
import { expect, test, mock, afterEach } from "bun:test";
import type { VisualNote, VisualNoteStore } from "@app/contracts";
import { createVisualReadHandler } from "@app/features/visual-notes/server/read";
import { measurePaper } from "@app/features/visual-notes/server/paper";
import { createNoteHandlers, createPhotoAnalysis } from "@app/features/visual-notes/server/index";

afterEach(restoreCopilot);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const jpegBase64 = await new Bun.Image(png).jpeg().toBase64();
const area = { x: 0.5, y: 0, w: 0.5, h: 0.5 };
const approved = {
  approved: true,
  account: "github.com/lee",
  id: "wall",
  revision: 1,
  photoId: "board",
  area,
  jpegBase64,
};
const account = { host: "github.com", login: "lee" };
const note: VisualNote = {
  id: "wall",
  title: "Private workshop",
  date: "2026-02-01",
  category: "Whiteboard",
  revision: 1,
  createdAt: 1,
  confidential: false,
  tags: ["secret"],
  photos: [{ id: "board", caption: "Private filename.jpg", width: 100, height: 100, warnings: [] }],
  pins: [
    {
      photoId: "board",
      x: 0.5,
      y: 0,
      w: 0.125,
      h: 0.25,
      text: "Guest checkout?",
      id: "human",
      votes: 1,
      state: "parked",
      origin: "human",
      next: [],
    },
  ],
  insights: [{ text: "Recheck", pinIds: ["human"], stale: true }],
  links: [{ pinId: "human", target: { occurrenceId: 2 }, dismissed: true }],
  retired: [{ photoId: "board", x: 0.625, y: 0, w: 0.125, h: 0.25 }],
};

function setup(value: unknown, source = note) {
  const complete = mock(async (_request: FakeRequest) => value);
  const open = mock(() => fakeCopilot(complete).agents);
  const handle = createVisualReadHandler(
    { get: async () => source },
    { require: async () => account },
    open,
  );
  const send = (changes: object = {}) =>
    handle(
      new Request("http://localhost/api/visual-notes/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...approved, ...changes }),
      }),
    );
  return { send, open, complete };
}

function background(read: () => Promise<unknown>) {
  let prior: VisualNote | undefined;
  const store: VisualNoteStore = {
    get: async () => prior,
    list: async () => (prior ? [prior] : []),
    image: async () => png,
    remove: async () => {},
    save: async (input) => {
      if (input.revision !== (prior?.revision ?? 0)) return;
      prior = { ...input, revision: input.revision + 1 };
      return prior;
    },
  };
  const complete = mock(async (_request: FakeRequest) => read());
  const requireAccount = mock(async () => account);
  const analysis = createPhotoAnalysis(
    store,
    { require: requireAccount },
    () => fakeCopilot(complete).agents,
  );
  const handlers = createNoteHandlers(store, analysis);
  const post = (body: object) =>
    new Request("http://localhost/api/visual-notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const upload = (
    confidential: boolean,
    ids: string[],
    metadata: Partial<Pick<VisualNote, "title" | "autoTitle">> = {},
  ) =>
    handlers.save(
      post({
        note: {
          ...note,
          revision: 0,
          links: [{ pinId: null, dismissed: false, target: { occurrenceId: 2 } }],
          ...prior,
          ...metadata,
          confidential,
          photos: [...(prior?.photos ?? []), ...ids.map((id) => ({ ...note.photos[0], id }))],
        },
        images: ids.map((id) => ({ id, data: png.toString("base64"), thumbnail: jpegBase64 })),
      }),
    );
  const again = (photoId: string) =>
    handlers.analyse(
      post({
        approved: true,
        id: note.id,
        revision: prior?.revision,
        photoId,
        account: approved.account,
      }),
    );
  const finished = async () => {
    for (let i = 0; i < 200; i++) {
      const [saved] = (await (await handlers.list()).json()) as VisualNote[];
      if (saved && !saved.photos.some((p) => p.analysis === "running")) return saved;
      await Bun.sleep(5);
    }
    throw new Error("Analysis did not finish");
  };
  return { handlers, upload, again, finished, complete, requireAccount, latest: () => prior };
}

test("a capture needs a confirmed session and cannot detach its last session", async () => {
  const { handlers, latest } = background(async () => ({ kind: "none", pins: [], insights: [] }));
  const save = (links: VisualNote["links"]) =>
    handlers.save(
      new Request("http://localhost/api/visual-notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          note: { ...note, confidential: true, revision: latest()?.revision ?? 0, links },
          images: latest() ? [] : [{ id: "board", data: jpegBase64, thumbnail: jpegBase64 }],
        }),
      }),
    );
  expect((await save([])).status).toBe(400);
  expect((await save(note.links)).status).toBe(400);
  expect(
    (await save([{ pinId: null, target: { occurrenceId: 2 }, dismissed: false }])).status,
  ).toBe(201);
  expect((await save([])).status).toBe(400);
});

test("private uploads, additions and retries never contact Copilot or request an account", async () => {
  const jobs = background(async () => ({}));
  expect((await jobs.upload(true, ["board"])).status).toBe(201);
  expect((await jobs.upload(true, ["more"])).status).toBe(200);
  expect((await jobs.again("board")).status).toBe(403);
  expect((await jobs.finished()).photos).toHaveLength(2);
  expect(jobs.requireAccount).not.toHaveBeenCalled();
  expect(jobs.complete).not.toHaveBeenCalled();
});

test("renaming a capture while the photo is being read protects the chosen title", async () => {
  const release = Promise.withResolvers<void>();
  const jobs = background(async () => {
    await release.promise;
    return {
      kind: "post-its",
      title: "Checkout ideas",
      pins: [
        { x: 0, y: 0.5, w: 0.25, h: 0.25, text: "Try checkout", votes: 0, next: [], angle: 0 },
      ],
      insights: [],
    };
  });
  await jobs.upload(false, ["board"], { title: "IMG_01", autoTitle: true });
  await jobs.upload(false, [], { title: "My workshop" });
  release.resolve();
  const saved = await jobs.finished();
  expect(saved.photos[0].detection).toBe("post-its");
  expect(saved.title).toBe("My workshop");
});

test("save returns before Copilot completes, only new photos run, and re-analysis replaces one successful reading", async () => {
  const gate = Promise.withResolvers<void>();
  let wording = "First";
  const jobs = background(async () => {
    await gate.promise;
    if (wording === "fail") throw new Error("Offline");
    return {
      kind: "post-its",
      title: `${wording} workshop ideas`,
      pins: [{ x: 0, y: 0.5, w: 0.25, h: 0.25, text: wording, votes: 0, next: [], angle: 0 }],
      insights: [{ text: `Summary ${wording}`, citations: [1] }],
    };
  });
  const saved = await jobs.upload(false, ["board", "second"], { autoTitle: true, title: "IMG_01" });
  expect(((await saved.json()) as VisualNote).photos.map((p) => p.analysis)).toEqual([
    "running",
    "running",
  ]);
  expect(jobs.latest()?.pins).toHaveLength(1);
  gate.resolve();
  const first = await jobs.finished();
  expect(first.title).toBe("First workshop ideas");
  expect(jobs.complete).toHaveBeenCalledTimes(2);
  expect(jobs.complete.mock.calls[0][0].attachments?.[0].data).toStartWith("/9j/");
  const generated = first.pins.find((p) => p.origin === "model" && p.photoId === "board");
  expect(generated?.text).toBe("First");
  await jobs.upload(false, []);
  await jobs.upload(false, ["third"]);
  await jobs.finished();
  expect(jobs.complete).toHaveBeenCalledTimes(3);
  wording = "Updated";
  expect((await jobs.again("board")).status).toBe(202);
  const updated = await jobs.finished();
  expect(updated.title).toBe(first.title);
  expect(updated.pins.find((p) => p.id === generated?.id)?.text).toBe("Updated");
  expect(updated.pins.find((p) => p.id === "human")).toEqual(note.pins[0]);
  expect(updated.pins.filter((p) => p.photoId !== "board").map((p) => p.text)).toEqual([
    "First",
    "First",
  ]);
  expect(updated.insights.map((i) => i.text)).toEqual([
    "Summary First",
    "Summary First",
    "Summary Updated",
  ]);
  wording = "fail";
  await jobs.again("board");
  const failed = await jobs.finished();
  expect(failed.photos[0].analysis).toBe("failed");
  expect(failed.pins).toEqual(updated.pins);
  expect(failed.insights).toEqual(updated.insights);
});

test("disabling Copilot cancels pending photos and discards a late result", async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const jobs = background(async () => {
    started.resolve();
    await release.promise;
    return { kind: "none", pins: [], insights: [] };
  });
  await jobs.upload(false, ["board", "other"]);
  await started.promise;
  await jobs.upload(true, []);
  release.resolve();
  await Bun.sleep(5);
  expect(jobs.complete).toHaveBeenCalledTimes(1);
  expect(jobs.latest()?.confidential).toBe(true);
  expect(jobs.latest()?.photos[0].analysedAt).toBeUndefined();
  expect(jobs.latest()?.insights).toEqual(note.insights);
});

test("never send unapproved, stale, private or metadata-bearing images or switch accounts", async () => {
  const { send, open } = setup({});
  const metadata = Buffer.concat([
    Buffer.from([255, 216, 255, 225, 0, 6]),
    Buffer.from("Exif"),
    Buffer.from(jpegBase64, "base64").subarray(2),
  ]);
  for (const changes of [
    { approved: false },
    { account: "github.com/personal" },
    { revision: 2 },
    { photoId: "unselected" },
    { area: { ...area, w: 0.8 } },
    { jpegBase64: metadata.toString("base64") },
  ]) {
    expect((await send(changes)).ok).toBe(false);
  }
  expect(open).not.toHaveBeenCalled();
  const confidential = setup({}, { ...note, confidential: true });
  expect((await confidential.send()).status).toBe(403);
  expect(confidential.open).not.toHaveBeenCalled();
});

test.each([
  "400 Invalid schema for response_format 'response': Missing 'next'.",
  "Execution failed: 400 output_config.format.schema: For 'array' type, property 'maxItems' is not supported",
])("a rejected response schema is reported as a format issue: %s", async (message) => {
  const jobs = background(async () => {
    throw new Error(message);
  });
  await jobs.upload(false, ["board"]);
  expect((await jobs.finished()).photos[0].analysis).toBe("schema");
});

test("paper edges correct an imprecise model box and ink does not change the sampled paper colour", () => {
  const data = new Uint8Array(200 * 120 * 4).fill(255);
  for (let y = 24; y < 84; y++)
    for (let x = 40; x < 110; x++) {
      data.set(y === 55 ? [0, 0, 0, 255] : [255, 201, 94, 255], (y * 200 + x) * 4);
    }
  const measured = measurePaper(
    { data, width: 200, height: 120 },
    { x: 0.23, y: 0.22, w: 0.32, h: 0.45 },
    0,
  );
  expect(measured).toEqual({ x: 0.2, y: 0.2, w: 0.35, h: 0.5, paper: "#ffc95e" });
});

const heading = {
  type: "text",
  x: 0.1,
  y: 0.05,
  w: 0.2,
  h: 0.04,
  angle: 0,
  stroke: "#20285b",
  fill: "transparent",
  points: [],
  text: "Customer Experience",
};
const smile = { ...heading, type: "illustration", x: 0.04, w: 0.05, h: 0.06, text: "" };

test("board headings, sketches and illustrations survive reading and re-analysis separately from pins", async () => {
  const jobs = background(async () => ({
    kind: "post-its",
    title: "Call Center Improvement",
    marks: [
      heading,
      smile,
      {
        ...heading,
        type: "line",
        text: "",
        points: [
          { x: 0, y: 0 },
          { x: 0.5, y: 1 },
          { x: 1, y: 0 },
        ],
      },
    ],
    pins: [
      { x: 0.1, y: 0.2, w: 0.1, h: 0.1, text: "Reduce wait time", votes: 0, angle: 0, next: [] },
    ],
    insights: [],
  }));
  await jobs.upload(false, ["board"]);
  const first = await jobs.finished();
  expect(first.photos[0].marks).toMatchObject([heading, smile, { type: "line" }]);
  expect(first.pins.filter((p) => p.origin === "model").map((p) => p.text)).toEqual([
    "Reduce wait time",
  ]);
  await jobs.again("board");
  expect((await jobs.finished()).photos[0].marks).toEqual(first.photos[0].marks);
});

test("drawing-only photos keep artwork without creating fake Post-its", async () => {
  const jobs = background(async () => ({
    kind: "none",
    title: "Customer Experience",
    marks: [heading, smile],
    pins: [],
    insights: [],
  }));
  await jobs.upload(false, ["board"], { autoTitle: true });
  const saved = await jobs.finished();
  expect(saved.photos[0]).toMatchObject({ detection: "drawing", marks: [heading, smile] });
  expect(saved.title).toBe("Customer Experience");
  expect(saved.pins).toEqual(note.pins);
});

test("masked readings map artwork to the approved area and cannot embed original image cutouts", async () => {
  const { send } = setup({ kind: "none", marks: [heading, smile], pins: [], insights: [] });
  const result = await (await send()).json();
  expect(result.marks).toMatchObject([{ type: "text", x: 0.55, y: 0.025, w: 0.1, h: 0.02 }]);
});

test("diagram nodes returned as sticky pins alone do not create false evidence", async () => {
  const jobs = background(async () => ({
    kind: "none",
    pins: [{ x: 0.2, y: 0.3, w: 0.1, h: 0.1, text: "API", votes: 0, angle: 0, next: [] }],
    insights: [{ text: "Diagram", citations: [1] }],
  }));
  await jobs.upload(false, ["board"]);
  const saved = await jobs.finished();
  expect(saved.photos[0].detection).toBe("none");
  expect(saved.pins).toEqual(note.pins);
  expect(saved.insights).toEqual([]);
});

test("arrows connect new regions without inventing steps or changing a human path", async () => {
  const pin = {
    x: 0,
    y: 0,
    w: 0.25,
    h: 0.5,
    votes: 1,
    text: "Guest checkout?",
    next: [2],
    angle: 0,
  };
  const { send } = setup({
    kind: "post-its",
    pins: [pin, { ...pin, x: 0.5, text: "Choose path", next: [1, 1, 2, 9] }],
    insights: [],
  });
  const { pins } = (await (await send()).json()) as VisualNote;
  expect(pins).toHaveLength(1);
  expect(pins[0].next).toEqual(["human"]);
  expect(note.pins[0].next).toEqual([]);
});

test("a cropped reread returns only additions and only cites surviving evidence", async () => {
  const pin = {
    x: 0,
    y: 0,
    w: 0.25,
    h: 0.5,
    votes: 1,
    text: "Guess checkout!",
    next: [],
    angle: 4,
  };
  const result = {
    kind: "post-its",
    pins: [
      pin,
      { ...pin, x: 0.25, text: "Retired" },
      { ...pin, x: 0.5, text: "[unclear] mobile?" },
    ],
    insights: [
      { text: "Conflicting reading", citations: [1] },
      { text: "Retired evidence", citations: [2, 3] },
      { text: "Question: mobile?", citations: [3, 3] },
      { text: "Fabrication", citations: [4] },
      { text: "No evidence", citations: [] },
    ],
  };
  const { send, complete, open } = setup(result);
  const before = structuredClone(note);
  const response = await send();
  expect(response.status).toBe(200);
  const { pins, insights } = (await response.json()) as VisualNote;
  expect(open).toHaveBeenCalledWith(account, null);
  const input = complete.mock.calls[0][0];
  expect(input.attachments?.[0].data).toBe(jpegBase64);
  expect(JSON.stringify(input)).not.toContain("Private");
  expect(JSON.stringify(input)).not.toContain("Guest checkout?");
  expect(note).toEqual(before);
  expect(pins).toHaveLength(1);
  expect(pins[0]).toMatchObject({
    x: 0.75,
    y: 0,
    w: 0.125,
    h: 0.25,
    origin: "model",
    photoId: "board",
    state: "open",
    text: "[unclear] mobile?",
    angle: 4,
    paper: expect.stringMatching(/^#[0-9a-f]{6}$/),
  });
  expect(insights).toEqual([
    {
      text: expect.stringContaining("not applied: “Guess checkout!”"),
      pinIds: ["human"],
      stale: false,
    },
    { text: "Question: mobile?", pinIds: [pins[0].id], stale: false },
  ]);
  const again = setup(result, {
    ...note,
    pins: [...note.pins, ...pins],
    insights: [...note.insights, ...insights],
  });
  expect(await (await again.send()).json()).toEqual({ pins: [], insights: [], marks: [] });
});

test("blank boards need no actions; malformed readings are retriable, not partial writes", async () => {
  expect(await (await setup({ kind: "none", pins: [], insights: [] }).send()).json()).toEqual({
    pins: [],
    insights: [],
    marks: [],
  });
  const invalid = setup({
    kind: "post-its",
    pins: [{ x: 1, y: 0, w: 0.5, h: 0.5, text: "Private", votes: 1, next: [], angle: 0 }],
    insights: [],
  });
  const response = await invalid.send();
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("Private");
});
