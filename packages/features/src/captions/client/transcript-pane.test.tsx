import { expect, mock, test } from "bun:test";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TranscriptPane } from "@app/features/captions/client/transcript-pane";
import { lookAround } from "@app/features/captions/client/transcript-view-store";
import { enterBrowser } from "@app/features/shared/client/test-browser";

const caption = {
  sessionId: 1,
  id: "a",
  speaker: "Dana",
  speakerId: "d",
  startedAt: 1000,
  at: 1000,
  text: "Review the checkout flow.",
};

test("transcript lines keep their text and existing note links without action menus", () => {
  for (const live of [false, true]) {
    const html = renderToStaticMarkup(
      <TranscriptPane
        captions={[caption]}
        speakers={[{ key: "d", name: "Dana" }]}
        gaps={[]}
        live={live}
        empty={null}
        links={() => <a href="/notes/checkout">Checkout board</a>}
      />,
    );
    expect(html).toContain(caption.text);
    expect(html).toContain('href="/notes/checkout"');
    expect(html.split("</ol>")[0]).not.toContain("<button");
  }
});

test("Back to now scrolls the live transcript viewport and resumes following", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  try {
    await act(async () =>
      root.render(
        <TranscriptPane
          captions={[caption]}
          speakers={[{ key: "d", name: "Dana" }]}
          gaps={[]}
          live
          empty={null}
          links={() => null}
        />,
      ),
    );
    const viewport = box.querySelector<HTMLDivElement>(
      '[data-slot="scroll-area-viewport"][role="log"]',
    )!;
    const scroll = mock(() => {});
    Object.defineProperties(viewport, {
      scrollHeight: { value: 1200 },
      scrollTo: { value: scroll },
    });
    await act(() => lookAround());
    const agent = createAgent();
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: "Back to now", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(scroll).toHaveBeenCalledWith({ top: 1200, behavior: "smooth" });
    expect(box.textContent).not.toContain("Back to now");
  } finally {
    await act(() => root.unmount());
    leave();
  }
});
