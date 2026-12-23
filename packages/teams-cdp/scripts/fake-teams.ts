/**
 * A pretend Teams meeting, for trying the app without one. It opens a hidden browser whose
 * `teams.microsoft.com` is a page from this file, with the same caption markup the adapter reads.
 * Nothing goes to the network. Start the app with the same `TEAMS_CDP_PORT`.
 *
 *   bun packages/teams-cdp/scripts/fake-teams.ts [--port 9333] [--control 9334] [--title "Q3 launch review"] [--play] [--pace 1]
 *
 * While it runs, POST to the control port: `/say {who, text}`, `/play {from, to, pace}`, `/captions {on}`,
 * `/end` and `/open`.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PEOPLE, SCRIPT } from "./sample-script";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "9333" },
    control: { type: "string", default: "9334" },
    title: { type: "string", default: "Q3 launch review" },
    id: { type: "string", default: "q3" },
    pace: { type: "string", default: "1" },
    play: { type: "boolean", default: false },
  },
});
const PORT = Number(values.port);
const TEAMS = "https://teams.microsoft.com/v2/";

const page = `<!doctype html><title>${values.title} | Contoso</title>
<body style="font:16px system-ui;background:#1f1f1f;color:#fff;padding:24px">
<div id="host"></div>
<script>
const open = indexedDB.open("Teams:conversation-manager:react-web-client:fake");
open.onupgradeneeded = () => open.result.createObjectStore("conversations", { keyPath: "id" });
open.onsuccess = () => open.result.transaction("conversations", "readwrite").objectStore("conversations").put({
  id: "19:meeting_${values.id}@thread.v2",
  threadProperties: { topic: ${JSON.stringify(values.title)} },
  lastMessage: { composetime: new Date().toISOString() },
});
const lines = new Map();
window.fake = {
  captions(on) {
    document.getElementById("host").innerHTML = on ? '<div data-tid="closed-caption-renderer-wrapper"></div>' : "";
  },
  line(key, name, id, text) {
    const list = document.querySelector('[data-tid="closed-caption-renderer-wrapper"]');
    if (!list) return;
    let item = lines.get(key);
    if (!item) {
      item = document.createElement("div");
      item.className = "fui-ChatMessageCompact";
      item.innerHTML = '<img alt=""><b data-tid="author"></b> <span data-tid="closed-caption-text"></span>';
      item.querySelector("img").setAttribute("src", "data:,/profilepicturev2/" + encodeURIComponent(id) + "?displayname=x");
      item.querySelector("b").textContent = name;
      list.append(item);
      lines.set(key, item);
      // Teams only keeps the last few on screen.
      while (list.children.length > 12) list.firstChild.remove();
    }
    item.querySelector("span").textContent = text;
  },
};
window.fake.captions(true);
</script>`;

const BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const browser = BROWSERS.find((path) => existsSync(path));
if (!browser) throw new Error("Needs Edge or Chrome");
const child = spawn(
  browser,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${mkdtempSync(join(tmpdir(), "fake-teams-"))}`,
    "--no-first-run",
    "--disable-sync",
    "--disable-extensions",
    "about:blank",
  ],
  { stdio: "ignore" },
);

type Target = { id: string; type: string; url: string; webSocketDebuggerUrl: string };
const targets = async () =>
  (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()) as Target[];

async function until<T>(find: () => Promise<T | undefined>): Promise<T> {
  for (let tries = 0; tries < 80; tries++) {
    const found = await find().catch(() => undefined);
    if (found) return found;
    await Bun.sleep(150);
  }
  throw new Error("The browser did not start");
}

let socket: WebSocket | undefined;
let sequence = 0;
const send = (method: string, params: object = {}) =>
  socket?.send(JSON.stringify({ id: ++sequence, method, params }));
const run = (expression: string) => send("Runtime.evaluate", { expression });

/** Answers every request of the page from here, so no real address is ever asked. */
async function openMeeting() {
  const target = await until(async () => {
    const response = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, {
      method: "PUT",
    });
    return (await response.json()) as Target;
  });
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket!.addEventListener("open", resolve, { once: true }));
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as {
      method?: string;
      params?: { requestId: string };
    };
    if (message.method !== "Fetch.requestPaused") return;
    send("Fetch.fulfillRequest", {
      requestId: message.params!.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }],
      body: Buffer.from(page).toString("base64"),
    });
  });
  send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  send("Page.navigate", { url: TEAMS });
  await Bun.sleep(700);
}

async function endMeeting() {
  for (const target of await targets()) {
    if (target.url.startsWith("https://teams.microsoft.com")) {
      await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`);
    }
  }
}

let spoken = 0;

/** Says one line the way Teams shows it: the text grows, and a word is sometimes rewritten. */
async function say(who: string, text: string, pace = 1) {
  const [name, id] = PEOPLE[who as keyof typeof PEOPLE] ?? [who, `8:orgid:${who.toLowerCase()}`];
  const key = `line-${++spoken}`;
  const words = text.split(" ");
  for (let count = 1; count <= words.length; count += 2) {
    const partial = words.slice(0, count).join(" ");
    run(
      `fake.line(${JSON.stringify(key)}, ${JSON.stringify(name)}, ${JSON.stringify(id)}, ${JSON.stringify(partial)})`,
    );
    await Bun.sleep(260 / pace);
  }
  run(
    `fake.line(${JSON.stringify(key)}, ${JSON.stringify(name)}, ${JSON.stringify(id)}, ${JSON.stringify(text)})`,
  );
}

async function play(from = 0, to = SCRIPT.length, pace = Number(values.pace)) {
  for (const [who, text] of SCRIPT.slice(from, to)) {
    await say(who, text, pace);
    await Bun.sleep(900 / pace);
  }
}

await openMeeting();
Bun.serve({
  port: Number(values.control),
  hostname: "127.0.0.1",
  idleTimeout: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const body = (await request.json().catch(() => ({}))) as Record<string, never>;
    if (pathname === "/say") await say(body.who, body.text, body.pace);
    else if (pathname === "/play") await play(body.from, body.to, body.pace);
    else if (pathname === "/captions") run(`fake.captions(${body.on === true})`);
    else if (pathname === "/end") await endMeeting();
    else if (pathname === "/open") await openMeeting();
    else return new Response("Unknown\n", { status: 404 });
    return new Response("ok\n");
  },
});
console.log(`“${values.title}” is on, port ${PORT}. Control: http://127.0.0.1:${values.control}`);
process.on("SIGINT", () => {
  child.kill();
  process.exit(0);
});
if (values.play) await play();
