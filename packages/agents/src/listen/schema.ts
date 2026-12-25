import { z } from "zod";

export const schema = z.object({
  suggestions: z.array(z.object({ text: z.string(), line: z.string() })),
});
