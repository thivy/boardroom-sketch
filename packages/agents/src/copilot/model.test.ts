import { expect, test } from "bun:test";
import { structuredTurn } from "@app/agents/copilot/model";
import { modelProblem } from "@app/contracts";

test("image input needs a vision model and travels as an inline JPEG, not a file or prompt", () => {
  const text = { id: "gpt-5.6-luna", vision: false };
  const vision = { id: "test-vision", vision: true };
  const request = { instructions: "Read the board", prompt: "Read", schema: { type: "object" } };
  const image = { ...request, jpegBase64: "/9j/AA==" };
  const account = { host: "example.invalid", login: "demo" };
  expect(
    modelProblem({ workspace: text.id, overrides: {} }, "readPostIts", [text, vision]),
  ).toContain("cannot read photos");
  expect(structuredTurn(image, { ...account, model: vision.id })).toEqual({
    model: vision.id,
    message: {
      prompt: request.prompt,
      responseSchema: request.schema,
      attachments: [
        { type: "blob", mimeType: "image/jpeg", data: image.jpegBase64, displayName: "board.jpg" },
      ],
    },
  });
  expect(structuredTurn(request, { ...account, model: text.id })).toEqual({
    model: text.id,
    message: { prompt: request.prompt, responseSchema: request.schema },
  });
});
