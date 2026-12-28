import { z } from "zod";
import { changesSchema } from "@app/agents/shared/changes-schema";
import { REVIEW_KINDS } from "@app/agents/shared/review-rules";

export const schema = changesSchema(REVIEW_KINDS).extend({ summary: z.string() });
