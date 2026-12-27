import { z } from "zod";
import { BOARD_MARKS } from "@app/contracts";
const fraction = z.number().min(0).max(1);
export const region = z
  .object({
    x: fraction,
    y: fraction,
    w: fraction.positive(),
    h: fraction.positive(),
  })
  .refine(({ x, y, w, h }) => x + w <= 1.00001 && y + h <= 1.00001);

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const boardMark = region.safeExtend({
  type: z.enum(BOARD_MARKS),
  text: z.string().trim().max(2000),
  stroke: colour,
  fill: z.union([colour, z.literal("transparent")]),
  angle: z.number().min(-180).max(180),
  points: z.array(z.object({ x: fraction, y: fraction })).max(128),
});

export const schema = z.object({
  title: z.string().trim().default(""),
  kind: z.enum(["post-its", "none"]),
  marks: z.array(boardMark).max(500).default([]),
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
