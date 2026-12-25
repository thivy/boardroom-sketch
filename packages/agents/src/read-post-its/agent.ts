import type { StructuredModel } from "@app/contracts";
import { structuredAgent } from "../shared/structured-agent";
import { instructions, prompt } from "./instructions";
import { schema } from "./schema";

const agent = structuredAgent(instructions, schema);
export const readPostIts = {
  schema: agent.schema,
  run(model: StructuredModel, input: { jpegBase64: string }, signal?: AbortSignal) {
    return agent.run(model, { prompt, jpegBase64: input.jpegBase64 }, signal);
  },
};
