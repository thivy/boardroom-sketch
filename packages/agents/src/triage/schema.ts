import { z } from "zod";

const ROUTES = ["extract_now", "batch", "skip"] as const;
const EXPECTS = [
  "decision",
  "commitment",
  "correction",
  "agreement",
  "objection",
  "question",
  "answer",
  "risk",
  "fact",
  "intention",
  "other",
] as const;

export const schema = z.object({
  route: z.enum(ROUTES),
  expects: z.array(z.enum(EXPECTS)),
  touches: z.array(z.string()),
  wakeConnect: z.boolean(),
});
