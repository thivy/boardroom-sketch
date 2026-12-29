import { resolve } from "node:path";
import {
  agentRoles,
  supportsDecisions,
  type AgentRole,
  type MeetingGraph,
  type SeriesNode,
} from "@app/contracts";
import { fakeCopilot, restoreCopilot, type FakeRequest } from "@app/agents/testing";

const page = Bun.file(resolve(import.meta.dir, "..", "..", "..", "docs", "agent-reference.html"));
const start = new Date(2026, 2, 9, 9, 0).getTime();
const captions = [
  ["Maya", "Can we add a guest checkout button that opens payment?"],
  ["Sam", "Who will test guest checkout on mobile?"],
  ["Jo", "I'll test it by Friday. We decided to pilot it on mobile."],
].map(([speaker, text], i) => ({
  speaker,
  speakerId: speaker,
  text,
  sessionId: 1,
  id: String(i + 1),
  startedAt: start + i * 10000,
  at: start + i * 10000,
}));
const turns = captions.map(({ id, sessionId, speaker, speakerId, text, at }) => ({
  id,
  sessionId,
  speaker,
  speakerId,
  startedAt: at,
  endedAt: at + 1000,
  lines: [{ id, text }],
}));
const base = {
  graphId: 1,
  people: [],
  attrs: {},
  origin: "stated" as const,
  confidence: 1,
  createdAt: start,
  updatedAt: start,
};
const graph: MeetingGraph = {
  graphId: 1,
  occurrenceId: 1,
  edges: [],
  nodes: [
    {
      ...base,
      id: "checkout",
      rootId: "checkout",
      type: "topic",
      title: "Guest checkout",
      status: "active",
      topicId: null,
    },
    {
      ...base,
      id: "test",
      rootId: "test",
      type: "question",
      title: captions[1].text,
      status: "open",
      topicId: "checkout",
    },
  ],
};
const review = { graph, turns, quotes: [], removed: [] };
const triage = { graph, turn: turns[2], earlier: turns.slice(0, 2), quotes: [] };
const topic = (title: string, rootId: string, occurrenceId: number): SeriesNode => ({
  title,
  rootId,
  nodeId: rootId,
  occurrenceId,
  type: "topic",
  status: "active",
  topicRoot: null,
  startedAt: start - (2 - occurrenceId) * 7 * 86400000,
});
const before = [topic("Checkout without signing in", "a", 1), topic("Delivery costs", "b", 1)];
const fresh = [topic("Guest checkout", "c", 2), topic("Shorter payment forms", "d", 2)];
const brief = {
  title: "Guest checkout",
  audience: "Mobile shoppers",
  does: ["Continue without an account"],
  mainScreen: "A cart with a Continue as guest button that opens payment.",
  assumptions: ["Use sample products."],
  look: "Quiet, high-contrast controls.",
};

function block(label: string, text: string) {
  return `<details><summary>${Bun.escapeHTML(label)}</summary>
<div class="sample"><pre tabindex="0"><code>${Bun.escapeHTML(text)}</code></pre></div></details>`;
}

async function generate() {
  const requests: FakeRequest[] = [];
  let reply: unknown;
  const { agents, opened, decisions, enableDecisions } = fakeCopilot((request) => {
    requests.push(request);
    return reply;
  });
  const blocks = new Map<AgentRole, string[]>();
  function record(role: AgentRole, label = "Example request") {
    const request = requests.shift();
    if (!request) throw new Error(`No request captured for ${role}`);
    const rows = blocks.get(role) ?? [block("System instructions", request.instructions)];
    if (role === "buildDemo" && label === "Visual note request")
      rows.push(block("System instructions · visual note", request.instructions));
    rows.push(block(label, request.prompt));
    if (request.responseSchema && !blocks.has(role))
      rows.push(block("Response schema · JSON", JSON.stringify(request.responseSchema, null, 2)));
    blocks.set(role, rows);
  }

  reply = { route: "batch", expects: [], touches: [], wakeConnect: false };
  await agents.triage(triage);
  record("triage", "Chat request");
  reply = { changes: [] };
  const batch = { ...review, touches: ["test"] };
  await agents.extract(batch);
  record("extract", "General extraction");
  const focuses = {
    "Theme discovery": ["topic"],
    Action: ["action"],
    Decision: ["decision"],
    Question: ["question"],
    Risk: ["risk", "constraint"],
    Idea: ["proposal", "claim", "entity"],
  };
  for (const [name, types] of Object.entries(focuses)) {
    const focus = { types, topic: name === "Theme discovery" ? undefined : brief.title };
    await agents.extract({ ...batch, turns: [turns[2]], before: turns.slice(0, 2), focus });
    record("extract", `Focused request · ${name}`);
  }
  await agents.connect(review);
  record("connect");
  reply = { changes: [], summary: "Mobile pilot." };
  await agents.wrapUp(review);
  record("wrapUp");
  reply = { matches: [] };
  await agents.compareTopics({ fresh, before });
  record("compareTopics", "Chat request");
  reply = { themes: [] };
  await agents.findThemes({ topics: [...before, ...fresh] });
  record("findThemes");

  const ask = [];
  for (const live of [false, true]) {
    const session = await agents.ask(
      {
        occurrence: {
          id: 1,
          meetingId: "example",
          kind: "meeting",
          title: "Checkout review",
          startedAt: start,
          endedAt: live ? null : start + 30000,
          captionCount: captions.length,
          sessions: [],
          speakers: [],
        },
        captions,
        gaps: [],
      },
      live ? "live" : "saved",
    );
    ask.push(
      block(
        `System addition · ${live ? "live" : "saved"} transcript`,
        opened.at(-1)!.systemMessage.content,
      ),
    );
    await session.close();
  }
  blocks.set("ask", [
    ...ask,
    block("Example user question", "Who offered to test guest checkout, and by when?"),
  ]);
  reply = { question: "Who will try it?" };
  await agents.nudge({ said: captions[0].text, asked: ["Who is this for?"] });
  record("nudge");
  reply = { title: "Checkout", kind: "none", pins: [], insights: [], marks: [] };
  for (const masked of [false, true]) {
    await agents.readPostIts({ jpegBase64: "synthetic", masked });
    record("readPostIts", masked ? "Masked or cropped request" : "Full board request");
  }
  reply = { ideas: [] };
  await agents.assessIdea({
    ideas: [{ title: brief.title, status: "proposed", lines: captions }],
    existing: [{ id: "q1", title: "Compare products" }],
  });
  record("assessIdea", "Assessment request");
  reply = brief;
  await agents.writeBrief({ title: brief.title, lines: captions });
  record("writeBrief");
  const draft = {
    brief,
    lines: [{ ref: "r1", text: captions[0].text }],
    names: ["Maya", "Sam", "Jo"],
  };
  const html = '<!doctype html><html><body><button data-ref="r1">Continue</button></body></html>';
  reply = html;
  await agents.buildDemo({ task: { kind: "build", ...draft }, libraries: [], visual: false });
  record("buildDemo", "New prototype request");
  await agents.buildDemo({
    task: { kind: "revise", ...draft, html, request: "Add an undo button." },
    libraries: [],
    visual: false,
  });
  record("buildDemo", "Revision request");
  await agents.buildDemo({
    task: { kind: "repair", html, problems: ["Continue does not respond."] },
    libraries: [],
    visual: false,
  });
  record("buildDemo", "Repair request");
  await agents.buildDemo({
    task: {
      kind: "build",
      brief: { ...brief, mainScreen: 'Mark the checkout control with data-ref="p1".' },
      lines: [],
      names: [],
    },
    libraries: [],
    visual: true,
  });
  record("buildDemo", "Visual note request");
  reply = { suggestions: [] };
  await agents.listen({
    title: brief.title,
    mainScreen: brief.mainScreen,
    already: ["Larger prices"],
    lines: [{ speaker: "Sam", text: "Could we undo the last step?" }],
  });
  record("listen");

  function recordDecisions(role: AgentRole) {
    const request = decisions.shift();
    if (!request || request.context.kind !== "text")
      throw new Error(`Missing decision request: ${role}`);
    const questions = request.questions.map((q) => `${q.name} · ${q.instructions}`).join("\n\n");
    blocks
      .get(role)!
      .unshift(
        block(
          "Decision questions · yes / no",
          `Shared context\n${request.context.text}\n\nQuestions\n${questions}`,
        ),
      );
  }
  enableDecisions((name) => (name === "commitment" ? 1 : 0));
  await agents.triage(triage, undefined, true);
  recordDecisions("triage");
  await agents.compareTopics({ fresh, before });
  recordDecisions("compareTopics");
  await agents.screenActions(["Drag products to compare prices", "Send the invoice"], () => {});
  recordDecisions("assessIdea");
  if (requests.length || decisions.length) throw new Error("Unassigned requests");
  let document = (await page.text()).replaceAll("\r\n", "\n");
  for (const role of agentRoles) {
    const slot = new RegExp(`<!-- prompts:${role} -->[\\s\\S]*?<!-- end:${role} -->`, "g");
    const rows = blocks.get(role);
    if (!rows?.length || document.match(slot)?.length !== 1)
      throw new Error(`Check reference coverage for ${role}`);
    document = document.replace(
      slot,
      () => `<!-- prompts:${role} -->\n${rows.join("\n")}\n<!-- end:${role} -->`,
    );
  }
  return document;
}

const document = await generate().finally(restoreCopilot);
if (Bun.argv.includes("--check")) {
  if (document !== (await page.text()).replaceAll("\r\n", "\n"))
    throw new Error("Refresh the agent reference before publishing.");
} else {
  await Bun.write(page, document);
}
console.log(
  `${agentRoles.length} agents, ${agentRoles.filter(supportsDecisions).length} decision paths`,
);
