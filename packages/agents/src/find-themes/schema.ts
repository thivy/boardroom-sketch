import { z } from "zod";

export const schema = z.object({
  themes: z.array(z.object({ title: z.string(), reason: z.string(), topics: z.array(z.string()) })),
});
