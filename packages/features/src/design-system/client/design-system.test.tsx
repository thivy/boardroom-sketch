import { expect, test } from "bun:test";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("the ui-sdk preview creates and completes an action without changing app preferences", async () => {
  const leave = enterBrowser();
  Object.defineProperty(window, "matchMedia", {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { DesignSystem } = await import("@app/features/design-system/client/index");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const agent = createAgent();
  try {
    document.documentElement.dataset.theme = "dark";
    await act(async () => {
      root.render(<DesignSystem />);
    });
    const priority = box.querySelector('svg[aria-label="Important"]');
    expect(priority?.getAttribute("role")).toBe("img");
    expect(priority?.getAttribute("aria-hidden")).not.toBe("true");
    expect(box.querySelector('button[type="submit"] svg')?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    const controls = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more");
    expect(controls.filter((control) => !control.label)).toEqual([]);
    const labels = controls.map((entry) => entry.label);
    for (const label of [
      "Action title",
      "Add action",
      "Color theme",
      "Replay position",
      "Meeting reminders",
      "Volume",
      "Meeting room",
      "Sample layout",
      "Filter icons",
    ]) {
      expect(labels).toContain(label);
    }
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: "Color theme", action: "setValue", args: ["Light"] },
          { ref: "Accent color", action: "setValue", args: ["Blue"] },
          { ref: "Action title", action: "setValue", args: ["Send the agenda"] },
          { ref: "Filter icons", action: "setValue", args: ["LayoutGrid"] },
        ],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.querySelector("main")?.dataset.theme).toBe("light");
    expect(box.querySelectorAll("#icons li")).toHaveLength(1);
    expect(box.querySelector('[aria-label="Blue"]')?.hasAttribute("data-checked")).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
    await act(() => box.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    const row = [...box.querySelectorAll("li")].find((item) =>
      item.textContent.includes("Send the agenda"),
    );
    expect(row).toBeDefined();
    const progress = box.querySelector('[role="progressbar"]')!;
    expect(progress.getAttribute("aria-valuemax")).toBe("4");
    await act(() => row!.querySelector<HTMLButtonElement>('[role="checkbox"]')!.click());
    expect(progress.getAttribute("aria-valuenow")).toBe("2");
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: "Reset preview", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(box.querySelector("main")?.dataset.theme).toBe("dark");
    expect(box.querySelector('[aria-label="Default"]')?.hasAttribute("data-checked")).toBe(true);
    expect(box.textContent).not.toContain("Send the agenda");
    expect(box.querySelectorAll("#icons li").length).toBeGreaterThan(1);
  } finally {
    await act(() => root.unmount());
    leave();
  }
});
