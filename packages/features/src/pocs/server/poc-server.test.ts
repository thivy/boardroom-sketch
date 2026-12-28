import { fakeCopilot, restoreCopilot } from "@app/agents/testing";
import { expect, test, afterEach } from "bun:test";
import { JSDOM } from "jsdom";
import { finishPage, originalPage } from "@app/features/pocs/server/page";
import { listenForChanges, type PocHandlerDeps } from "@app/features/pocs/server/poc-handlers";

afterEach(restoreCopilot);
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
    openAgents: async () =>
      fakeCopilot(({ prompt }) => {
        prompts.push(prompt);
        return { suggestions };
      }).agents,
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

test("comparison highlights the chosen control and reports sign-in after a guest click without returning page text", async () => {
  const page = finishPage(
    '<html><head></head><body><button data-ref="p1">Continue as guest</button></body></html>',
  );
  const { window } = new JSDOM(page, { runScripts: "outside-only" });
  const messages: unknown[] = [];
  const parent = { postMessage: (message: unknown) => messages.push(message) };
  Object.defineProperty(window, "parent", { value: parent });
  try {
    window.eval(window.document.querySelector("script")!.textContent!);
    const button = window.document.querySelector("button")!;
    button.scrollIntoView = () => {};
    button.getBoundingClientRect = () => new window.DOMRect(0, 0, 100, 30);
    button.onclick = () => {
      window.document.body.innerText = "Sign in to your private account";
    };
    window.dispatchEvent(
      new window.MessageEvent("message", {
        source: parent as unknown as Window,
        data: { to: "boardroom-poc", kind: "locate", ref: "p1" },
      }),
    );
    expect(button.classList.contains("br:[outline:3px_solid_#2f55d4]!")).toBe(true);
    button.click();
    await Bun.sleep(550);
    expect(messages).toContainEqual({
      from: "boardroom-poc",
      kind: "tried",
      ref: "p1",
      guest: true,
      signIn: true,
    });
    expect(JSON.stringify(messages)).not.toContain("private account");
  } finally {
    window.close();
  }
});
