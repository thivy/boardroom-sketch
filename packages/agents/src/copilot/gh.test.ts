import { expect, test } from "bun:test";
import { parseHosts } from "@app/agents/copilot/gh";

const states = (entry: object) =>
  parseHosts(
    JSON.stringify({ hosts: { "github.com": [{ login: "dana", active: true, ...entry }] } }),
  ).map((account) => account.state);

test("only a refused token counts as an expired sign-in", () => {
  expect(states({ state: "success" })).toEqual(["ok"]);
  expect(
    states({ state: "error", error: "HTTP 401: Bad credentials (https://api.github.com/)" }),
  ).toEqual(["expired"]);
  // A slow or missing connection must not send somebody to sign in again in the middle of a meeting.
  expect(states({ state: "timeout" })).toEqual(["ok"]);
  expect(
    states({ state: "error", error: "dial tcp: lookup api.github.com: no such host" }),
  ).toEqual(["ok"]);
});
