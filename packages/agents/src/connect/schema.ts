import { changesSchema } from "../shared/changes-schema";
import { REVIEW_KINDS } from "../shared/review-rules";

export const schema = changesSchema(REVIEW_KINDS);
