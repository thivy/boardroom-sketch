import { structuredAgent } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

export const connect = structuredAgent(instructions, schema, "medium");
