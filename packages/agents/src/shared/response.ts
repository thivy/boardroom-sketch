import { z } from "zod";
import { parseJson } from "@app/agents/copilot/model";

export function responseSchema(output: z.ZodType) {
  return z.toJSONSchema(output, {
    target: "draft-7",
    override({ jsonSchema }) {
      // Claude rejects collection and numeric bounds in structured output requests.
      // Keep these checks and defaults in the original Zod schema used by validate().
      delete jsonSchema.default;
      delete jsonSchema.maxItems;
      delete jsonSchema.minimum;
      delete jsonSchema.maximum;
      delete jsonSchema.exclusiveMinimum;
      delete jsonSchema.exclusiveMaximum;
    },
  });
}

export function deadline(signal: AbortSignal | undefined, timeoutMs: number) {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export function validate<Output extends z.ZodType>(schema: Output, content: string | undefined) {
  const parsed = schema.safeParse(parseJson(content));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid Copilot response at ${issue.path.join(".") || "root"}: ${issue.code}`);
  }
  return parsed.data;
}
