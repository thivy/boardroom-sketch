import { expect, test } from "bun:test";
import { detect, publicHints } from "@app/teams-workiq/auth";

test("local detection only reads version and public hints, never the CLI application ID", async () => {
  const args: string[][] = [];
  const config = {
    account: "ada@example.org",
    tenantId: "example.org",
    clientId: crypto.randomUUID(),
    other: "private",
  };
  const result = await detect(new AbortController().signal, async (command) => {
    args.push(command);
    return command[0] === "--version" ? "1.2.3.4+build" : JSON.stringify(config);
  });
  expect(args).toEqual([["--version"], ["config", "show"]]);
  expect(result).toEqual({ version: "1.2.3.4", account: "ada@example.org", tenant: "example.org" });
  expect(publicHints("No configuration found.")).toEqual({});
  expect(publicHints("{bad")).toEqual({});
  expect(
    publicHints('{"account":"not an account","tenantId":"https://example.org"}').tenant,
  ).toBeUndefined();
});

test("a cancelled detection does not proceed to inspect configuration", async () => {
  const controller = new AbortController();
  const commands: string[][] = [];
  await expect(
    detect(controller.signal, async (args) => {
      commands.push(args);
      controller.abort();
      return "1.2.3";
    }),
  ).rejects.toThrow();
  expect(commands).toHaveLength(1);
});
