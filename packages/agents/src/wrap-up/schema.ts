import { z } from "zod";
import { changesSchema } from "../shared/changes-schema";
import { REVIEW_KINDS } from "../shared/review-rules";

export const schema = changesSchema(REVIEW_KINDS).extend({ summary: z.string() });
