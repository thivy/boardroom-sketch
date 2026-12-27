import { z } from "zod";
const fraction = z.number().min(0).max(1);
export const region = z
  .object({
    x: fraction,
    y: fraction,
    w: fraction.positive(),
    h: fraction.positive(),
  })
  .refine(({ x, y, w, h }) => x + w <= 1.00001 && y + h <= 1.00001);

export const schema = z.object({
  title: z.string().trim().default(""),
  kind: z.enum(["post-its", "none"]),
  pins: z
    .array(
      region.safeExtend({
        text: z.string().trim().min(1).max(2000),
        votes: z.int().min(0).max(10000),
        angle: z.number().min(-45).max(45),
        // Copilot requires every property in the response schema. No outgoing arrows means [].
        next: z.array(z.int().positive()).max(200),
      }),
    )
    .max(200),
  insights: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(1000),
        citations: z.array(z.int()).max(200),
      }),
    )
    .max(30),
});
