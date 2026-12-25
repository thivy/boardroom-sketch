import { z } from "zod";

export const schema = z.object({
  title: z.string(),
  audience: z.string(),
  does: z.array(z.string()),
  mainScreen: z.string(),
  assumptions: z.array(z.string()),
  look: z.string(),
});
