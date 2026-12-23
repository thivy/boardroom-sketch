import { app } from "electron";
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const START_TIMEOUT_MS = 90_000;
/** Tried first: what the page keeps in the browser, such as day or night paper, belongs to its port. */
const PREFERRED_PORT = 41_730;

let child;

function serverPaths() {
  const resources = app.isPackaged ? process.resourcesPath : path.join(appDirectory, "build");
  return {
    entry: path.join(resources, "server", "server", "index.mjs"),
    bun: path.join(resources, "bun", process.platform === "win32" ? "bun.exe" : "bun"),
  };
}

function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(300);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

const claimPort = (port) =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const claimed = server.address().port;
      server.close(() => resolve(claimed));
    });
  });

const freePort = () => claimPort(PREFERRED_PORT).catch(() => claimPort(0));

/** Why the server is not there, in words for a person, with the rest for whoever has to fix it. */
export class ServerError extends Error {
  constructor(message, detail) {
    super(message);
    this.detail = detail;
  }
}

/** Starts the app's server and resolves with its address once it answers. `onExit` hears of a crash later. */
export async function startServer(onExit) {
  const port = await freePort();
  const dataDirectory = app.getPath("userData");
  const logPath = path.join(dataDirectory, "server.log");
  const { bun, entry } = serverPaths();
  mkdirSync(dataDirectory, { recursive: true });
  writeFileSync(logPath, "");

  const output = [];
  const detail = () =>
    `${output.slice(-30).join("\n")}\n\nBun: ${bun}\nServer file: ${entry}\nLog: ${logPath}`.trim();
  let ready = false;

  const started = spawn(bun, [entry], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_PATH: path.join(dataDirectory, "transcripts.db"),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child = started;
  const capture = (chunk) => {
    const line = chunk.toString().trimEnd();
    if (!line) return;
    appendFileSync(logPath, `${line}\n`);
    output.push(line);
  };
  started.stdout.on("data", capture);
  started.stderr.on("data", capture);
  started.once("error", (error) => output.push(error.message));
  started.once("exit", (code, signal) => {
    output.push(`The server stopped (${signal ?? `exit code ${code ?? "unknown"}`}).`);
    if (ready && child === started)
      onExit(new ServerError("Boardroom Sketch stopped working.", detail()));
  });

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (started.pid === undefined || started.exitCode !== null || started.signalCode !== null) {
      throw new ServerError("Boardroom Sketch could not start.", detail());
    }
    if (await isPortListening(port)) {
      ready = true;
      return `http://127.0.0.1:${port}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  started.kill();
  throw new ServerError("Boardroom Sketch is taking too long to start.", detail());
}

export function stopServer() {
  const running = child;
  child = undefined;
  if (running && running.exitCode === null && running.signalCode === null) running.kill();
}
