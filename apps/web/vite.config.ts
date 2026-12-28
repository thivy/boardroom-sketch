import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // The dependency scanner follows imports into server-only code; the SDK is Node-only and has no browser build.
  optimizeDeps: { exclude: ["@microsoft/copilot-sdk"] },
  // Bundle every dependency into the production server output so the published package needs no
  // node_modules. In dev, Vite's module runner can't inline CommonJS packages such as react.
  // The Copilot SDK stays out of the bundle: it finds its runtime in a platform package at run time.
  ssr: command === "build" ? { noExternal: true, external: ["@microsoft/copilot-sdk"] } : {},
  // Workspace packages ship TypeScript source; Vite compiles them as part of the app graph.
  plugins: [
    tanstackStart({
      router: {
        plugins: [
          {
            name: "workspace-route-imports",
            init({ generator }) {
              // TanStack only emits relative or machine-specific absolute paths. Convert before
              // formatting and caching so the generated file and virtual client tree agree.
              const build = generator.buildRouteTree.bind(generator);
              generator.buildRouteTree = (options) => {
                const tree = build(options);
                tree.routeTreeContent = tree.routeTreeContent.replace(
                  /(\bfrom\s+|\bimport\(\s*)(['"])\.\//g,
                  "$1$2@app/web/",
                );
                return tree;
              };
            },
          },
        ],
      },
    }),
    nitro({ rollupConfig: { external: ["@microsoft/copilot-sdk"] } }),
    viteReact(),
    tailwindcss(),
  ],
}));
