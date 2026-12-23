import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

export function startDictation(send) {
  const script = readFileSync(new URL("./dictation.ps1", import.meta.url), "utf8");
  const executable = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const child = spawn(executable, ["-NoProfile", "-NonInteractive", "-Command", script], {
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
