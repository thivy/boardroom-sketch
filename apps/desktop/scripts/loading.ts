import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { build } from "vite";

await build({
  root: fileURLToPath(new URL("../loading/", import.meta.url)),
  configFile: false,
  base: "./",
  plugins: [tailwindcss()],
});
