import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { enterBrowser } from "@app/features/shared/client/test-browser";

let leave: () => void;

beforeAll(() => {
  leave = enterBrowser();
});

afterAll(() => leave());

test("the shortcuts of a live meeting leave a select alone", async () => {
  const { listenForDrift } = await import("@app/features/meeting/client/replay");
  const onEscape = mock(() => {});
  const starts = mock((): number[] => []);
  const stop = listenForDrift({ starts, live: true, onEscape });
  document.body.innerHTML = `
    <button id="plain"></button>
    <button id="closed" role="combobox"></button>
    <div role="listbox"><div id="option" role="option"><span id="inside"></span></div></div>`;
  const press = (id: string) => {
    for (const key of ["d", "Escape"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true });
      document.getElementById(id)!.dispatchEvent(event);
    }
  };

  press("closed");
  press("option");
  press("inside");
  expect(starts).not.toHaveBeenCalled();
  expect(onEscape).not.toHaveBeenCalled();

  press("plain");
  expect(starts).toHaveBeenCalledTimes(1);
  expect(onEscape).toHaveBeenCalledTimes(1);
  stop();
});
