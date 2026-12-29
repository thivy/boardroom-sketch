import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

function command() {
  const script = readFileSync(new URL("./dictation.ps1", import.meta.url), "utf8");
  const executable = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  return { executable, args: ["-NoProfile", "-NonInteractive", "-Sta", "-Command", script] };
}

export async function listMicrophones() {
  const { executable, args } = command();
  const { stdout } = await promisify(execFile)(executable, args, {
    windowsHide: true,
    timeout: 10000,
    env: { ...process.env, BOARDROOM_SPEECH_LIST: "1" },
  });
  const devices = JSON.parse(stdout);
  if (!Array.isArray(devices)) throw new Error("Could not list microphones.");
  return devices;
}

export function startDictation(send, deviceId = "") {
  if (typeof deviceId !== "string" || deviceId.length > 1024 || deviceId.includes("\0"))
    throw new Error("Invalid microphone selection.");
  const { executable, args } = command();
  const child = spawn(executable, args, {
    env: { ...process.env, BOARDROOM_SPEECH_LIST: "", BOARDROOM_SPEECH_DEVICE: deviceId },
    windowsHide: true,
    stdio: ["pipe", "pipe", "inherit"],
  });
  let ended = false;
  function finish(event) {
    if (ended) return;
    ended = true;
    send(event);
  }
  function fail() {
    finish({
      type: "error",
      text: "Windows speech recognition stopped. Check the microphone and try again.",
    });
    child.kill();
  }
  child.once("error", fail);
  child.stdin.once("error", fail);
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (ended) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      fail();
      return;
    }
    if (event.type === "error") finish(event);
    else send(event);
  });
  child.once("close", (code) => {
    if (code === 0) finish({ type: "end" });
    else if (!ended) fail();
  });
  return {
    stop() {
      child.stdin.end();
    },
    abort() {
      ended = true;
      child.kill();
    },
  };
}
