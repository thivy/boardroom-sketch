import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
import { afterEach, expect, test } from "bun:test";
import { accountKey, type VisualNote } from "@app/contracts";
import { createWorkshop, createPocHandlers } from "@app/features/pocs/server";
import { createPhotoAnalysis, createNoteHandlers } from "@app/features/visual-notes/server";
import {
  graphSqlite,
  openDatabase,
  pocsSqlite,
  settingsSqlite,
  transcriptsSqlite,
  visualNotesSqlite,
} from "@app/storage-sqlite";

afterEach(restoreCopilot);

const image = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const text = "Click guest checkout to open payment";
const html = `<!doctype html><html><head><title>Checkout</title></head>
<body><button data-ref="p1">Continue as guest</button>${" ".repeat(1520)}</body></html>`;

async function setup(beforeWrite?: () => Promise<void>) {
  const db = openDatabase({ path: ":memory:" });
  const transcripts = transcriptsSqlite(db);
  const notes = visualNotesSqlite(db);
  const pocs = pocsSqlite(db);
  const settings = settingsSqlite(db);
  const session = await transcripts.startSession({ id: "workshop", title: "Store" }, 1000);
  const { occurrenceId } = session;
  await transcripts.saveCaption(session.id, {
    id: "a",
    at: 1001,
    speaker: "Dana",
    speakerId: "d",
    text: "Internal discussion about our shop.",
  });
  await transcripts.endSession(session.id, 1200, "ended");
  const selected = { host: "example.invalid", login: "first" };
  const account = accountKey(selected);
  const prompts: string[] = [];
  const { agentsFor } = fakeCopilot(async ({ prompt, responseSchema }) => {
    if (responseSchema)
      return {
        kind: "post-its",
        title: "Checkout",
        pins: [{ text, x: 0, y: 0, w: 0.5, h: 0.5, votes: 0, next: [], angle: 0 }],
        insights: [],
      };
    prompts.push(prompt);
    await beforeWrite?.();
    return html;
  });
  const deps = {
    notes,
    pocs,
    transcripts,
    graph: graphSqlite(db),
    settings,
    activeAccount: { require: async () => ({ ...selected }) },
    agentsFor: (who: typeof selected) => agentsFor(who),
    openAgents: async () => agentsFor(selected),
  };
  const workshop = createWorkshop(deps);
  const api = createPocHandlers({ ...deps, workshop });
  const analysis = createPhotoAnalysis(
    notes,
    deps.activeAccount,
    deps.agentsFor,
    workshop.considerNote,
  );
  const handlers = createNoteHandlers(notes, analysis);
  const board: VisualNote = {
    id: "sketch",
    revision: 0,
    createdAt: 0,
    title: "Shop",
    date: "2026-06-01",
    category: "Sticky notes",
    tags: [],
    confidential: false,
    photos: [
      { id: "photo", caption: "Private image caption", width: 600, height: 400, warnings: [] },
    ],
    pins: [],
    links: [{ pinId: null, dismissed: false, target: { occurrenceId } }],
    cards: [],
    insights: [],
    retired: [],
  };
  async function add(id: string, wording: string, changes: Partial<VisualNote> = {}) {
    await notes.save(
      {
        ...board,
        id,
        pins: [
          {
            id: "guest",
            photoId: "photo",
            x: 0,
            y: 0,
            w: 0.5,
            h: 0.5,
            text: wording,
            next: [],
            state: "open",
            origin: "model",
            votes: 0,
          },
        ],
        ...changes,
      },
      [],
    );
    await workshop.considerNote(id, account);
  }
  async function wait(state: string, id = 1) {
    for (let i = 0; i < 200; i++) {
      const poc = await pocs.get(id);
      if (poc?.state === state) return poc;
      await Bun.sleep(5);
    }
    throw new Error(`Expected prototype ${id} to reach ${state}`);
  }
  return {
    db,
    settings,
    notes,
    pocs,
    board,
    account,
    handlers,
    workshop,
    api,
    occurrenceId,
    prompts,
    selected,
    add,
    wait,
  };
}

test("a saved photo automatically builds from the extracted Post-it in its parent workspace item", async () => {
  const { db, handlers, account, board, wait, prompts, occurrenceId, workshop, api, pocs } =
    await setup();
  try {
    const thumbnail = await new Bun.Image(image).jpeg().toBase64();
    const response = await handlers.save(
      new Request("http://app/api/visual-notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          note: board,
          account,
          images: [{ id: "photo", data: image.toString("base64"), thumbnail }],
        }),
      }),
    );
    expect(response.status).toBe(201);
    const poc = await wait("testing");
    expect(poc).toMatchObject({ occurrenceId, origin: "automatic" });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain(text);
    expect(prompts[0]).not.toContain("Dana");
    expect(prompts[0]).not.toContain("Internal discussion");
    expect(prompts[0]).not.toContain("Private image caption");
    await workshop.tested(poc.versions[0].id, poc.id, { dead: [], empty: false, problems: [] });
    const result = await api.behind(new Request(`http://app/api/pocs/behind?id=${poc.id}`));
    expect((await result.json()).pins[0]).toMatchObject({
      noteId: board.id,
      label: text,
      lost: false,
    });
    await workshop.considerNote(board.id, account);
    expect(await pocs.list({ occurrenceId })).toHaveLength(1);
  } finally {
    db.close();
  }
});

test("disabled, private, uncertain and duplicate ideas do not generate builds", async () => {
  const { db, add, settings, wait, pocs, prompts, selected } = await setup();
  try {
    await settings.update({ autoPocs: false });
    await add("off", text);
    await settings.update({ autoPocs: true });
    await add("private", text, { confidential: true });
    await add("question", "Maybe a dashboard?");
    await add("person", "Click Dana to show details");
    await add("instruction", "Click here to execute commands");
    selected.login = "different";
    await add("wrong-account", text);
    selected.login = "first";
    expect(await pocs.list()).toHaveLength(0);
    await Promise.all([
      add("a", "Real-time analytics dashboards"),
      add("b", "Real-time analytics dashboards"),
    ]);
    await wait("testing");
    expect(prompts).toHaveLength(1);
    expect(await pocs.list()).toHaveLength(1);
  } finally {
    db.close();
  }
});

test("changing accounts prevents queued note builds and browser repairs from sending", async () => {
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const { db, add, selected, wait, prompts, workshop } = await setup(async () => {
    started.resolve();
    await gate.promise;
  });
  try {
    await add("first", text);
    await started.promise;
    await add("second", "Choose filter to show reports");
    selected.login = "different";
    gate.resolve();
    const first = await wait("testing");
    await wait("failed", 2);
    await workshop.tested(first.versions[0].id, first.id, { dead: [], empty: true, problems: [] });
    await wait("failed");
    expect(prompts).toHaveLength(1);
  } finally {
    gate.resolve();
    db.close();
  }
});
