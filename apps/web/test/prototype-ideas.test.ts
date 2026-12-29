import { afterEach, expect, test } from "bun:test";
import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
import type { PocIdea } from "@app/contracts";
import { createWorkshop, createPocHandlers } from "@app/features/pocs/server";
import {
  graphSqlite,
  openDatabase,
  pocsSqlite,
  settingsSqlite,
  transcriptsSqlite,
  visualNotesSqlite,
} from "@app/storage-sqlite";

afterEach(restoreCopilot);

async function until(done: () => Promise<boolean>) {
  for (let i = 0; i < 150; i++) {
    if (await done()) return;
    await Bun.sleep(5);
  }
  throw new Error("Prototype state did not settle");
}

test("a captured idea accumulates context while only reviewed snapshots reach generation", async () => {
  using db = openDatabase({ path: ":memory:" });
  const graph = graphSqlite(db);
  const transcripts = transcriptsSqlite(db);
  const settings = settingsSqlite(db);
  const pocs = pocsSqlite(db);
  const session = await transcripts.startSession({ id: "review", title: "Shopping" }, 1000);
  const { occurrenceId } = session;
  const { id: graphId } = await graph.ensureGraph(occurrenceId);
  await settings.update({ autoPocs: true, liveGraphConsentAt: 1 });
  const gate = Promise.withResolvers<void>();
  const generation = Promise.withResolvers<void>();
  const briefs: string[] = [];
  const pages: string[] = [];
  let relation = "new";
  const { agentsFor } = fakeCopilot(async ({ instructions, prompt }) => {
    if (instructions.startsWith("You decide"))
      return {
        ideas: [
          {
            id: "i1",
            verdict: "strong",
            why: "People want to compare products.",
            sameAs: relation === "new" ? null : "q1",
            relation,
            open: ["Which devices?"],
          },
        ],
      };
    if (instructions.startsWith("You turn")) {
      briefs.push(prompt);
      await gate.promise;
      return {
        title: "Product comparison",
        audience: "Shoppers",
        does: ["Compare items"],
        mainScreen: "Products",
        look: "Simple",
        assumptions: [],
      };
    }
    pages.push(prompt);
    await generation.promise;
    return `<!doctype html><html><head><title>Compare</title></head><body><button data-ref="r1">Compare</button>${" ".repeat(1550)}</body></html>`;
  });
  const who = { host: "example.invalid", login: "demo" };
  const deps = {
    graph,
    transcripts,
    settings,
    pocs,
    notes: visualNotesSqlite(db),
    activeAccount: { require: async () => who },
    agentsFor: () => agentsFor(who),
    openAgents: async () => agentsFor(who),
  };
  const workshop = createWorkshop(deps);
  const api = createPocHandlers({ ...deps, workshop });
  const url = `http://app/api/pocs?occurrence=${occurrenceId}`;
  const request = (method: string, body: object) =>
    new Request(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const cards = async (): Promise<PocIdea[]> =>
    (await (await api.list(new Request(url))).json()).ideas;
  let n = 0;
  async function capture(title: string, kind: string) {
    relation = kind;
    const id = String(++n);
    await transcripts.saveCaption(session.id, {
      id,
      at: 1001 + n,
      speaker: "Alex",
      speakerId: "a",
      text: title,
    });
    await graph.createNode({
      graphId,
      type: "proposal",
      title,
      evidence: [{ sessionId: session.id, captionId: id, quote: title }],
    });
    workshop.observer.settled({ occurrenceId, graphId });
    await until(async () => (await pocs.suggestions(occurrenceId)).length === n);
  }
  await capture("Compare products", "new");
  await capture("Drag up to three items", "same");
  const [first] = await cards();
  expect(first.snapshot.requirements).toEqual(["Compare products", "Drag up to three items"]);
  expect(first.quotes).toHaveLength(2);
  expect(await pocs.list()).toHaveLength(0);
  expect(briefs).toHaveLength(0);
  const source = { occurrenceId, rootId: first.rootId, revision: first.revision };
  expect(
    (
      await api.act(
        request("PATCH", {
          ...source,
          action: "editIdea",
          title: "Side by side",
          notes: "Keep it accessible",
        }),
      )
    ).status,
  ).toBe(200);
  expect((await api.build(request("POST", source))).status).toBe(409);
  const [edited] = await cards();
  const build = await api.build(request("POST", { ...source, revision: edited.revision }));
  expect(build.status).toBe(202);
  const { id } = await build.json();
  await until(async () => briefs.length === 1);
  const current = async () => (await (await api.list(new Request(url))).json()).pocs[0];
  expect((await current()).progress.brief).toBeUndefined();
  await capture("Highlight differences", "same");
  expect((await cards())[0].changes).toEqual(["Added: Highlight differences"]);
  expect(briefs[0]).toContain("Keep it accessible");
  expect(briefs[0]).not.toContain("Highlight differences");
  gate.resolve();
  await until(async () => pages.length === 1);
  expect(await current()).toMatchObject({
    state: "building",
    versions: [],
    progress: { brief: { title: "Product comparison", does: ["Compare items"] } },
  });
  generation.resolve();
  const ready = async () => {
    await until(async () => (await pocs.get(id))?.state === "testing");
    const version = (await pocs.get(id))!.versions[0];
    await workshop.tested(version.id, id, { empty: false, dead: [], problems: [] });
    return version;
  };
  const v1 = await ready();
  expect(await current()).toMatchObject({
    state: "ready",
    progress: null,
    versions: [{ brief: v1.brief }],
  });
  expect(v1.snapshot?.title).toBe("Side by side");
  expect(pages[0]).not.toContain("Highlight differences");
  const [updated] = await cards();
  expect(updated.changes).toEqual(["Added: Highlight differences"]);
  expect(
    (await api.act(request("PATCH", { action: "update", id, revision: updated.revision }))).status,
  ).toBe(202);
  const v2 = await ready();
  expect(v2.version).toBe(2);
  expect(pages[1]).toContain("Highlight differences");
  expect((await cards())[0].changes).toEqual([]);
  expect(
    (await api.act(request("PATCH", { action: "update", id, revision: updated.revision }))).status,
  ).toBe(409);
  expect((await pocs.get(id))?.versions.map((v) => v.state)).toEqual(["ready", "ready"]);
  await capture("Only allow two items", "conflict");
  await capture("Explore price history", "related");
  const [original, related] = await cards();
  expect(original.snapshot.conflicts).toContain("Only allow two items");
  expect(original.snapshot.title).toBe("Side by side");
  expect(related.related).toBe(original.rootId);
  expect(
    (
      await api.act(
        request("PATCH", {
          occurrenceId,
          rootId: related.rootId,
          revision: related.revision,
          action: "dismissIdea",
        }),
      )
    ).status,
  ).toBe(200);
  expect(await createWorkshop(deps).ideas(occurrenceId, await pocs.list())).toHaveLength(1);
  await capture("Show product availability", "related");
  const [, suggestion] = await cards();
  const link = {
    occurrenceId,
    rootId: suggestion.rootId,
    revision: suggestion.revision,
    action: "linkIdea",
  };
  expect((await api.act(request("PATCH", { ...link, target: "foreign" }))).status).toBe(409);
  expect((await api.act(request("PATCH", { ...link, target: original.rootId }))).status).toBe(200);
  const combined = await cards();
  expect(combined).toHaveLength(1);
  expect(combined[0].changes).toContain("Added: Show product availability");
  expect(pages).toHaveLength(2);
  expect(await pocs.list()).toHaveLength(1);
});
