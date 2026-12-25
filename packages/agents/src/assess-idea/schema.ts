import { z } from "zod";

export const schema = z.object({
  ideas: z.array(
    z.object({
      id: z.string(),
      verdict: z.enum(["strong", "possible", "no"]),
      why: z.string(),
      sameAs: z.string().nullable(),
    }),
  ),
});
