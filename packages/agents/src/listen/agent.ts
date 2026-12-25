import { structuredAgent } from "../shared/structured-agent";
import { instructions } from "./instructions";
import { schema } from "./schema";

export const listen = structuredAgent(instructions, schema, "low");
