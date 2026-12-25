import { z } from "zod";

export const schema = z.object({
  matches: z.array(z.object({ now: z.string(), before: z.string() })),
});
