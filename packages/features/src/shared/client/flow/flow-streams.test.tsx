import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { layoutFlow } from "@app/features/shared/flow/flow-layout";
import type { Flow } from "@app/features/shared/flow/flow-model";
import { PALETTES } from "@app/features/shared/flow/palette";
import { FlowStreams } from "@app/features/shared/client/flow/flow-streams";

test("renders one dotted stream per evidence stroke, and dims unrelated streams", () => {
  const flow: Flow = {
    speakers: [{ key: "dana", name: "Dana", colour: 0 }],
    topics: [{ id: "topic", title: "Launch", kind: "topic" }],
    items: [
      {
        id: "item",
        rootId: "item",
        type: "decision",
        status: "decided",
        outcome: "agreed",
        title: "Launch",
        topicId: "topic",
        owner: null,
        due: null,
        byHand: false,
        wasInk: false,
        firstSaidAt: 0,
      },
    ],
    strokes: ["one", "two"].map((id) => ({
      id,
      line: id,
      speaker: "dana",
      colour: 0,
      topicId: "topic",
      itemId: "item",
      type: "decision",
      outcome: "agreed",
      saidAt: 0,
    })),
  };
  const layout = layoutFlow(flow, { width: 900, height: 500 });
  const html = renderToStaticMarkup(
    <FlowStreams layout={layout} loose={[]} lit={new Set(["one"])} palette={PALETTES.dark} />,
  );
  expect(html.match(/<path /g)).toHaveLength(2);
  expect(html.match(/stroke-dasharray="2 4"/g)).toHaveLength(2);
  expect(html).toContain('opacity="0.1"');
  expect(html).toContain('opacity="0.8"');
});
