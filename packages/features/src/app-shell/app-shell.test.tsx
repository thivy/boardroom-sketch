import { expect, test } from "bun:test";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("collapsing the sidebar keeps the toolbar and page together and removes hidden navigation from focus", async () => {
  const leave = enterBrowser();
  Object.defineProperty(window, "matchMedia", {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  const { createRoot } = await import("react-dom/client");
  const { AppShell } = await import("@app/features/app-shell/app-shell");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  try {
    await act(async () =>
      root.render(
        <AppShell
          home={<a href="/" />}
          navItems={[]}
          recent={null}
          search="Search"
          account={<button>Settings</button>}
        >
          <h1>Workspace</h1>
        </AppShell>,
      ),
    );
    const frame = box.querySelector("main")!;
    const toolbar = frame.previousElementSibling!;
    const toggle = toolbar.querySelector<HTMLButtonElement>('[data-sidebar="trigger"]')!;
    const sidebar = box.querySelector('[data-slot="sidebar-container"]')!;
    expect(sidebar.querySelector('[data-sidebar="footer"]')?.textContent).toBe("Settings");
    expect(toolbar.textContent).toContain("Search");
    expect(toolbar.textContent).not.toContain("Settings");
    expect(frame.textContent).not.toContain("Search");
    const page = frame.querySelector("h1");
    expect(page?.textContent).toBe("Workspace");
    await act(() => toggle.click());
    expect(sidebar.hasAttribute("inert")).toBe(true);
    expect(frame.previousElementSibling).toBe(toolbar);
    expect(frame.querySelector("h1")).toBe(page);
    await act(() => toggle.click());
    expect(sidebar.hasAttribute("inert")).toBe(false);
  } finally {
    await act(() => root.unmount());
    leave();
  }
});
