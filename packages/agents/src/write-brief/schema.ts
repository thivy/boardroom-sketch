import { z } from "zod";

const list = z.array(z.string().trim()).overwrite((items) => items.filter(Boolean));

export const schema = z.object({
  title: z
    .string()
    .trim()
    .overwrite((title) => title.slice(0, 80))
    .min(1),
  audience: z.string().trim(),
  does: list.min(1),
  mainScreen: z.string().trim().min(1),
  assumptions: list,
  look: z.string().trim(),
});
