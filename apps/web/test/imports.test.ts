import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { parseSync, Visitor } from "vite";

const root = resolve(import.meta.dir, "../../..");
const sources = new Bun.Glob("{apps,packages}/*/{src,scripts,test}/**/*.{ts,tsx,js,jsx,cjs,mjs}");

test("local imports use workspace aliases and respect feature boundaries", async () => {
  const violations = new Set<string>();
  const files = [
    ...sources.scanSync({ cwd: root }),
    ...new Bun.Glob(".github/scripts/*.mjs").scanSync({ cwd: root }),
    "apps/web/vite.config.ts",
  ];
  expect(files.some((file) => file.endsWith("routeTree.gen.ts"))).toBe(true);
  for (const file of files) {
    const path = file.replaceAll("\\", "/");
    const [, workspace, , feature, layer] = path.split("/");
    const check = (source: string) => {
      const [, , area, side] = source.split("/");
      const relative = /^\.\.?(\/|$)/.test(source);
      const local = workspace === "features" && source.startsWith("@app/features/");
      const foreign = area !== feature && area !== "shared" && area !== "app-header";
      const opposite =
        (layer === "client" && side === "server") || (layer === "server" && side === "client");
      if (relative || (local && (foreign || opposite))) violations.add(`${path}: ${source}`);
    };
    const { program, errors } = parseSync(path, await Bun.file(resolve(root, file)).text());
    if (errors.length) throw new Error(`${path}: ${errors[0].message}`);
    new Visitor({
      ImportDeclaration: (node) => check(node.source.value),
      ExportNamedDeclaration: (node) => {
        if (node.source) check(node.source.value);
      },
      ExportAllDeclaration: (node) => check(node.source.value),
      TSImportType: (node) => check(node.source.value),
      ImportExpression(node) {
        if (node.source.type === "Literal" && typeof node.source.value === "string")
          check(node.source.value);
        if (node.source.type === "TemplateLiteral") check(node.source.quasis[0].value.raw);
      },
      CallExpression({ callee, arguments: [arg] }) {
        const requireCall = callee.type === "Identifier" && callee.name === "require";
        const mock =
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          callee.object.name === "mock" &&
          callee.property.type === "Identifier" &&
          callee.property.name === "module";
        if ((requireCall || mock) && arg?.type === "Literal" && typeof arg.value === "string")
          check(arg.value);
      },
    }).visit(program);
  }
  expect([...violations]).toEqual([]);
});
