import { expect, test } from "bun:test";
import { finishPage, originalPage } from "./page";
import { listenForChanges, type PocHandlerDeps } from "./poc-handlers";

const line = (id: string, speaker: string, text: string, startedAt: number) => ({
  id,
  sessionId: 1,
  speaker,
  speakerId: speaker.toLowerCase(),
  text,
  at: startedAt,
  startedAt,
});

const CAPTIONS = [
  line("a", "Tom", "Said before it was on screen.", 100),
  line("b", "Dana", "Could the full days be crossed out?", 200),
  line("c", "Tom", "And show the van on the day it arrives.", 300),
];

async function listen(suggestions: { text: string; line: string }[], consent: number | null = 1) {
  const prompts: string[] = [];
  const deps = {
    settings: { get: async () => ({ liveGraphConsentAt: consent }) },
    pocs: { get: async () => ({ id: 1, occurrenceId: 1, title: "Calendar", versions: [] }) },
    transcripts: { getOccurrence: async () => ({ captions: CAPTIONS }) },
    openModel: async () => ({
      complete: async ({ prompt }: { prompt: string }) => {
        prompts.push(prompt);
        return { value: { suggestions } };
      },
    }),
  } as unknown as PocHandlerDeps;
  const response = await listenForChanges(
    new Request("http://app/api/pocs/listen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: 1, since: 150, already: [] }),
    }),
    deps,
  );
  return { status: response.status, body: await response.json(), prompts };
}

test("a request is found by its line's label, or by its words when the model answers with those", async () => {
  const { body, prompts } = await listen([
    { text: "Cross out full days", line: "c1" },
    { text: "Show the van", line: "And show the van on the day it arrives." },
    { text: "Made up", line: "Nobody said this" },
  ]);
  const found = body.suggestions.map((item: { captionId: string }) => item.captionId);
  expect(found).toEqual(["b", "c"]);
  // What was said before it was on screen is never read.
  expect(prompts[0]).not.toContain("Said before");
});

test("nothing is listened to without consent", async () => {
  const { status, body, prompts } = await listen([], null);
  expect(status).toBe(409);
  expect(body.code).toBe("consent");
  expect(prompts).toHaveLength(0);
});

test("a finished page locks itself down before anything in it can run, and can be handed back as written", () => {
  const written =
    "<!doctype html><html><head><title>x</title><script>go()</script></head><body><p>Hi</p></body></html>";
  const page = finishPage(written);
  expect(page.indexOf("Content-Security-Policy")).toBeLessThan(page.indexOf("go()"));
  expect(originalPage(page)).toBe(written);
});
