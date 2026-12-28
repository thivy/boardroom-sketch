import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import type { Root } from "react-dom/client";
import { enterBrowser } from "@app/features/shared/client/test-browser";
import type { AccountsView } from "@app/features/settings/client/use-accounts";

const realFetch = globalThis.fetch;
const put = mock((_choice: unknown) => {});
let leave: () => void;
let root: Root | undefined;

beforeAll(() => {
  leave = enterBrowser();
});

afterEach(async () => {
  await act(() => root?.unmount());
  root = undefined;
  put.mockClear();
});

afterAll(() => {
  globalThis.fetch = realFetch;
  leave();
});

const account = (login: string, active: boolean) =>
  ({ host: "github.com", login, active, state: "ok", source: "cli" }) as const;

const inForce: AccountsView = {
  installed: true,
  ignoresEnvironmentToken: false,
  accounts: [account("work", true), account("home", false)],
  choice: { mode: "specific", host: "github.com", login: "work" },
  current: { host: "github.com", login: "work" },
  problem: null,
};

async function show(view: AccountsView) {
  const { createRoot } = await import("react-dom/client");
  const { AccountPicker } = await import("@app/features/settings/client/account-picker");
  globalThis.fetch = mock(async (_url: unknown, init?: RequestInit) => {
    put(JSON.parse(String(init?.body)));
    return Response.json(view);
  }) as unknown as typeof fetch;
  const onChosen = mock(() => {});
  const box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <AccountPicker view={view} onChosen={onChosen} />
      </QueryClientProvider>,
    ),
  );
  const radio = (text: string) =>
    [...box.querySelectorAll<HTMLElement>("[role=radio]")].find((item) =>
      [...item.querySelectorAll("span")].some((part) => part.textContent === text),
    )!;
  return { box, radio, onChosen };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

async function press(key: string) {
  await act(() => {
    const target = document.activeElement!;
    const options = { key, code: key === " " ? "Space" : key, bubbles: true, cancelable: true };
    const down = target.dispatchEvent(new KeyboardEvent("keydown", options));
    const up = target.dispatchEvent(new KeyboardEvent("keyup", options));
    // What a browser does for a focused button, which jsdom leaves out.
    if ((key === "Enter" && down) || (key === " " && down && up)) (target as HTMLElement).click();
  });
  await settle();
}

test("arrow keys look through the accounts, and only Space or Enter uses one", async () => {
  const { radio, onChosen } = await show(inForce);
  await act(() => radio("work").focus());
  await press("ArrowDown");

  expect(document.activeElement).toBe(radio("home"));
  expect(radio("home").getAttribute("aria-checked")).toBe("false");
  expect(put).not.toHaveBeenCalled();

  await press(" ");
  expect(put.mock.calls).toEqual([[{ mode: "specific", host: "github.com", login: "home" }]]);
  expect(onChosen).toHaveBeenCalledTimes(1);

  put.mockClear();
  await press("Enter");
  expect(put.mock.calls).toEqual([[{ mode: "specific", host: "github.com", login: "home" }]]);
});

test("an account the terminal switched to is not ticked until somebody agrees to it", async () => {
  const { box, radio, onChosen } = await show({
    ...inForce,
    choice: { mode: "cli" },
    current: null,
    problem: { code: "changed", message: "The GitHub CLI now uses work." },
  });
  expect(box.querySelectorAll("[aria-checked=true]")).toHaveLength(0);

  await act(() => radio("Same as GitHub CLI").click());
  await settle();
  expect(put.mock.calls).toEqual([[{ mode: "cli" }]]);
  expect(onChosen).toHaveBeenCalledTimes(1);
});

test("pressing the account already in use answers the question once", async () => {
  const { radio, onChosen } = await show(inForce);
  await act(() => radio("work").click());
  await settle();
  expect(put.mock.calls).toEqual([[{ mode: "specific", host: "github.com", login: "work" }]]);
  expect(onChosen).toHaveBeenCalledTimes(1);
});
