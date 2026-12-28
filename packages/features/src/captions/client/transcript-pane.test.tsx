import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TranscriptPane } from "@app/features/captions/client/transcript-pane";

test("transcript lines keep their text and existing note links without action menus", () => {
  const caption = {
    sessionId: 1,
    id: "a",
    speaker: "Dana",
    speakerId: "d",
    startedAt: 1000,
    at: 1000,
    text: "Review the checkout flow.",
  };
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
