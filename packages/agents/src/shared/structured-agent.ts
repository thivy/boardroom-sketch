import type { StructuredRequest, StructuredResponse } from "@app/contracts";
import { z } from "zod";

type Prepared = Pick<StructuredRequest, "prompt" | "jpegBase64">;

export function structuredRequest<Input, Request extends Prepared, Output extends z.ZodType>(
  instructions: string,
  output: Output,
  prepare: (input: Input) => Request,
  { effort, timeoutMs = 90_000 }: { effort?: "low" | "medium" | "high"; timeoutMs?: number } = {},
) {
  const schema = z.toJSONSchema(output, {
    target: "draft-7",
    override({ jsonSchema }) {
      // Defaults are for parsing sparse replies, not part of Copilot's strict schema.
      delete jsonSchema.default;
    },
  });
  function request(input: Input, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(timeoutMs);
    const stop = signal ? AbortSignal.any([signal, deadline]) : deadline;
    // Keep local labels and evidence maps out of the SDK request.
    const { prompt, jpegBase64, ...context } = prepare(input);
    const data = {
      prompt,
      ...(jpegBase64 !== undefined && { jpegBase64 }),
      instructions,
      schema,
      timeoutMs,
      ...(effort && { effort }),
    };
    function validate(answer: StructuredResponse) {
      stop.throwIfAborted();
      const parsed = output.safeParse(answer.value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(
          `Invalid Copilot response at ${issue.path.join(".") || "root"}: ${issue.code}`,
        );
      }
      return { ...answer, value: parsed.data, context, promptChars: prompt.length };
    }
    return { data, stop, validate };
  }
  return { schema, prepare, request };
}
