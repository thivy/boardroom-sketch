import type { StructuredModel, StructuredRequest } from "@app/contracts";
import { z } from "zod";

export function structuredAgent<Output extends z.ZodType>(
  instructions: string,
  output: Output,
  effort?: "low" | "medium" | "high",
) {
  const schema = z.toJSONSchema(output, {
    target: "draft-7",
    override({ jsonSchema }) {
      // Defaults are for parsing sparse replies, not part of Copilot's strict schema.
      delete jsonSchema.default;
    },
  });
  return {
    schema,
    async run(
      model: StructuredModel,
      input: Pick<StructuredRequest, "prompt" | "jpegBase64">,
      signal?: AbortSignal,
    ) {
      const answer = await model.complete(
        { ...input, instructions, schema, ...(effort && { effort }) },
        signal,
      );
      const parsed = output.safeParse(answer.value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(
          `Invalid Copilot response at ${issue.path.join(".") || "root"}: ${issue.code}`,
        );
      }
      return { ...answer, value: parsed.data };
    },
  };
}
