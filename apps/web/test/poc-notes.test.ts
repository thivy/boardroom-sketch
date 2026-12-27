import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
import { afterEach, expect, test } from "bun:test";
import type { NotePin, VisualNote } from "@app/contracts";
import { createPocHandlers, createWorkshop } from "@app/features/pocs/server";
import {
  graphSqlite,
  openDatabase,
  pocsSqlite,
  settingsSqlite,
  transcriptsSqlite,
  visualNotesSqlite,
} from "@app/storage-sqlite";

afterEach(restoreCopilot);

const pin: NotePin = {
  id: "guest",
  photoId: "photo",
  x: 0.1,
  y: 0.2,
  w: 0.4,
  h: 0.1,
  text: "Click guest checkout to open payment",
  next: [],
  state: "open",
  origin: "human",
  votes: 0,
};
const board: VisualNote = {
  id: "sketch",
  revision: 0,
  createdAt: 0,
  title: "Checkout",
  date: "2026-06-01",
  category: "Sketch",
  tags: [],
  confidential: false,
  photos: [
    { id: "photo", caption: "Private image caption", width: 600, height: 400, warnings: [] },
  ],
  pins: [pin],
  links: [],
  insights: [],
  cards: [],
  agenda: [],
  reviewing: null,
  retired: [],
};
const html = `<!doctype html><html><head><title>Checkout</title></head>
  <body><button data-ref="p1">Continue as guest</button><div data-ref="p2">Payment</div>${" ".repeat(1520)}</body></html>`;

function setup(beforeWrite?: () => Promise<void>) {
  const db = openDatabase({ path: ":memory:" });
  const pocs = pocsSqlite(db);
  const notes = visualNotesSqlite(db);
  const transcripts = transcriptsSqlite(db);
  const prompts: string[] = [];
  const selected = { host: "example.invalid", login: "first" };
  const { agentsFor } = fakeCopilot(async ({ prompt, responseSchema }) => {
    if (responseSchema) throw new Error("No transcript briefing expected");
    prompts.push(prompt);
    await beforeWrite?.();
    return html;
  });
  const deps = {
    notes,
    pocs,
    transcripts,
    graph: graphSqlite(db),
    settings: settingsSqlite(db),
    activeAccount: { require: async () => ({ ...selected }) },
    openAgents: async () => agentsFor(selected),
    agentsFor: (who: typeof selected) => agentsFor(who),
  };
  const workshop = createWorkshop(deps);
  workshop.stopNoteSweep();
  const api = createPocHandlers({ ...deps, workshop });
  const post = (data: object) =>
    api.noteAction(
      new Request("http://app/api/pocs/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ noteId: board.id, revision: 1, ...data }),
      }),
    );
  const wait = async (id: number) => {
    for (let n = 0; n < 50; n++) {
      const poc = await pocs.get(id);
      if (poc?.state === "testing") return poc.versions[0];
      await Bun.sleep(5);
    }
    throw new Error("Build did not reach the locked-frame test");
  };
  return { db, pocs, notes, transcripts, prompts, workshop, api, post, wait, selected };
}

const pass = { dead: [], empty: false, problems: [] };
const build = {
  action: "build",
  audience: "Shopper",
  goal: "Continue as guest without signing in",
  unchanged: "Keep desktop checkout",
  pinIds: ["guest", "pay"],
};

test("an account change blocks queued builds and later browser repairs before sending", async () => {
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const { db, pocs, notes, prompts, workshop, post, wait, selected } = setup(async () => {
    started.resolve();
    await gate.promise;
  });
  try {
    await notes.save(
      {
        ...board,
        pins: [
          { ...pin, next: ["pay"] },
          { ...pin, id: "pay", y: 0.6, text: "Pay" },
        ],
      },
      [],
    );
    const first = await (await post(build)).json();
    await started.promise;
    const second = await (await post(build)).json();
    selected.login = "second";
    gate.resolve();
    const version = await wait(first.id);
    await workshop.tested(version.id, first.id, { ...pass, empty: true });
    for (const id of [first.id, second.id]) {
      for (let i = 0; i < 50 && (await pocs.get(id))?.state !== "failed"; i++) await Bun.sleep(5);
      expect(await pocs.get(id)).toMatchObject({
        state: "failed",
        error: expect.stringContaining("account"),
      });
    }
    expect(prompts).toHaveLength(1);
  } finally {
    gate.resolve();
    db.close();
  }
});

test("a standalone draft stays locked; a rejected sketch revision preserves the working version", async () => {
  const { db, pocs, notes, transcripts, workshop, api, post, wait, prompts } = setup();
  try {
    await notes.save(
      {
        ...board,
        pins: [
          { ...pin, next: ["pay"] },
          { ...pin, id: "pay", y: 0.6, text: "Pay" },
        ],
      },
      [],
    );
    expect((await post({ ...build, goal: "Tap Continue" })).status).toBe(400);
    expect((await post({ ...build, pinIds: ["missing"] })).status).toBe(400);
    const response = await post(build);
    expect(response.status).toBe(202);
    const { id, occurrenceId } = await response.json();
    expect(occurrenceId).toBeNull();
    expect(await transcripts.listOccurrences()).toEqual([]);
    const first = await wait(id);
    expect(await pocs.testQueue()).toMatchObject({
      active: true,
      waiting: { id, versionId: first.id, version: first.version },
    });
    expect(first.pins.map((p) => p.pinId)).toEqual(["guest", "pay"]);
    expect(prompts[0]).toContain("leads to control 2");
    expect(prompts[0]).toContain("Keep desktop checkout");
    expect(prompts[0]).not.toContain("Private image caption");
    const page = await api.view(new Request(`http://app/api/pocs/view?version=${first.id}`));
    expect(page.headers.get("Content-Security-Policy")).toContain("sandbox allow-scripts");
    expect(await page.text()).not.toContain(board.id);
    await workshop.tested(first.id, id, pass);
    expect(await pocs.testQueue()).toEqual({ active: false, waiting: null });
    const comparison = {
      action: "compare",
      pocId: id,
      pinId: "guest",
      versionId: first.id,
      verdict: "missing",
    };
    expect((await post(comparison)).status).toBe(200);
    expect((await pocs.noteOptions(board.id)).comparisons[0].verdict).toBe("missing");
    expect((await post({ ...build, pocId: id, baseId: first.id })).status).toBe(202);
    const second = await wait(id);
    expect(second.pins.map((p) => p.ref)).toEqual(["p1", "p2"]);
    expect(second.request).toBe(build.goal);
    await workshop.tested(second.id, id, { ...pass, empty: true });
    const repair = await wait(id);
    await workshop.tested(repair.id, id, { ...pass, empty: true });
    const final = await pocs.get(id);
    expect(final?.error).toContain("nothing changed");
    expect(final?.versions.filter((v) => v.state === "ready").map((v) => v.id)).toEqual([first.id]);
    await notes.remove(board.id);
    const behind = await api.behind(
      new Request(`http://app/api/pocs/behind?id=${id}&version=${first.id}`),
    );
    expect((await behind.json()).pins[0]).toMatchObject({ lost: true, label: null });
  } finally {
    db.close();
  }
});

test("automation is opt-in, rejects private, ambiguous and conflicting imports and claims each interaction only once", async () => {
  const { db, pocs, notes, prompts, workshop, post, wait } = setup();
  try {
    await notes.save({ ...board, confidential: true }, []);
    expect((await pocs.noteOptions(board.id)).automatic).toBe(false);
    await workshop.considerNotes();
    expect((await post({ action: "automatic", on: true })).status).toBe(200);
    await notes.save({ ...board, id: "private", confidential: true }, []);
    await notes.save({ ...board, id: "weak", pins: [{ ...pin, text: "Maybe next quarter?" }] }, []);
    await notes.save(
      {
        ...board,
        id: "conflict",
        pins: [pin, { ...pin, id: "other", text: "Must require sign-in" }],
      },
      [],
    );
    await workshop.considerNotes();
    expect(await pocs.list()).toEqual([]);
    expect(prompts).toHaveLength(0);
    await notes.save({ ...board, id: "clear" }, []);
    await notes.save({ ...board, id: "duplicate" }, []);
    await Promise.all([workshop.considerNotes(), workshop.considerNotes()]);
    const [poc] = await pocs.list();
    const draft = await wait(poc.id);
    await workshop.tested(draft.id, poc.id, pass);
    await notes.save(
      { ...board, id: "related", pins: [{ ...pin, text: "Tap checkout to open receipts" }] },
      [],
    );
    await workshop.considerNotes();
    expect(await pocs.list()).toHaveLength(1);
    expect(prompts).toHaveLength(1);
  } finally {
    db.close();
  }
});

test("a meeting revision links the pin and exact discussion without handing the discussion to the code model", async () => {
  const { db, pocs, notes, transcripts, workshop, api, post, wait, prompts } = setup();
  try {
    const session = await transcripts.startSession({ id: "meeting", title: "Workshop" }, 1000);
    const target = {
      occurrenceId: session.occurrenceId,
      sessionId: session.id,
      captionId: "mobile",
    };
    const text = "We should test on mobile first.";
    await transcripts.saveCaption(session.id, {
      id: target.captionId,
      speaker: "Dana",
      speakerId: "dana",
      text,
      at: 1010,
    });
    await notes.save({ ...board, links: [{ pinId: pin.id, target, dismissed: false }] }, []);
    const poc = await pocs.create({
      occurrenceId: session.occurrenceId,
      ideas: [],
      title: "Checkout",
      origin: "asked",
      why: "Try it",
    });
    const old = await pocs.addVersion({
      pocId: poc.id,
      request: null,
      brief: {
        title: "Checkout",
        audience: "Shopper",
        does: ["Check out"],
        mainScreen: "Cart",
        look: "Simple",
        assumptions: [],
      },
      references: [],
      html,
      model: null,
      durationMs: 10,
    });
    await pocs.setVersionState(old.id, "ready");
    await pocs.update(poc.id, { state: "ready" });
    const request = { ...build, pinIds: [pin.id], pocId: poc.id, baseId: old.id };
    expect((await post({ ...request, goal: `Add ${text}` })).status).toBe(400);
    expect((await post({ ...request, goal: "Add checkout for Dana" })).status).toBe(400);
    expect((await post(request)).status).toBe(202);
    const next = await wait(poc.id);
    expect(prompts[0]).not.toContain(text);
    expect(prompts[0]).not.toContain("Dana");
    await workshop.tested(next.id, poc.id, pass);
    const behind = async () =>
      (
        await api.behind(new Request(`http://app/api/pocs/behind?id=${poc.id}&version=${next.id}`))
      ).json();
    expect((await behind()).pins[0]).toMatchObject({
      label: pin.text,
      evidence: [target],
      lost: false,
    });
    db.query("DELETE FROM captions WHERE session_id=? AND source_id=?").run(
      session.id,
      target.captionId,
    );
    expect((await behind()).pins[0]).toMatchObject({ evidence: [], lost: true });
  } finally {
    db.close();
  }
});
