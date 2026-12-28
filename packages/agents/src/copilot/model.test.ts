import { expect, test } from "bun:test";
import { structuredTurn } from "@app/agents/copilot/model";

test("image input needs a vision model and travels as an inline JPEG, not a file or prompt", () => {
  const text = { id: "gpt-5.6-luna", vision: false };
  const vision = { id: "test-vision", vision: true };
  const request = { instructions: "Read the board", prompt: "Read", schema: { type: "object" } };
  const image = { ...request, jpegBase64: "/9j/AA==" };
  expect(() => structuredTurn([text], image)).toThrow("vision");
  expect(structuredTurn([text, vision], image)).toEqual({
    model: vision.id,
    message: {
      prompt: request.prompt,
      responseSchema: request.schema,
      attachments: [
        { type: "blob", mimeType: "image/jpeg", data: image.jpegBase64, displayName: "board.jpg" },
      ],
    },
  });
  expect(structuredTurn([vision, text], request)).toEqual({
    model: text.id,
    message: { prompt: request.prompt, responseSchema: request.schema },
  });
});
