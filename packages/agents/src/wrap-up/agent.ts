import { structuredAgent } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

export const wrapUp = structuredAgent(instructions, schema, "medium");
