import electronPath from "electron";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const web = resolve(root, "../web");

// On Windows, stopping a package-script wrapper can leave its Vite child listening.
process.chdir(web);
const vite = await createServer({ server: { host: "127.0.0.1", port: 3100 } });

try {
  await vite.listen();
  vite.printUrls();
  const url = vite.resolvedUrls?.local[0];
  if (!url) throw new Error("Vite did not provide a local development URL.");

  const electron = spawn(electronPath as unknown as string, [".", ...process.argv.slice(2)], {
    cwd: root,
    env: { ...process.env, BOARDROOM_SKETCH_DEV_URL: new URL(url).origin },
    stdio: "inherit",
  });
  const stop = () => electron.kill();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const [code] = await once(electron, "exit");
  process.exitCode = code ?? 0;
} finally {
  await vite.close();
}
