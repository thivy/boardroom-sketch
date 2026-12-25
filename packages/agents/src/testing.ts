import type { StructuredModel, StructuredRequest, StructuredResponse } from "@app/contracts";
import { definition as assessIdea } from "./assess-idea/agent";
import { definition as compareTopics } from "./compare-topics/agent";
import { definition as connect } from "./connect/agent";
import { definition as extract } from "./extract/agent";
import { definition as findThemes } from "./find-themes/agent";
import { definition as listen } from "./listen/agent";
import { definition as nudge } from "./nudge/agent";
import { definition as readPostIts } from "./read-post-its/agent";
import { definition as triage } from "./triage/agent";
import { definition as wrapUp } from "./wrap-up/agent";
import { definition as writeBrief } from "./write-brief/agent";

export { demoPrompt } from "./build-demo/prompt";

/** Account-independent request definitions for local previews and tests. */
export const definitions = {
  triage,
  extract,
  connect,
  wrapUp,
  compareTopics,
  findThemes,
  nudge,
  readPostIts,
  assessIdea,
  writeBrief,
  listen,
} as const;

/** Exercise prompts and response validation against a synthetic model without a Copilot session. */
export function bindStructured(model: StructuredModel) {
  function bind<Input, Result>(
    request: (
      input: Input,
      signal?: AbortSignal,
    ) => {
      data: StructuredRequest;
      stop: AbortSignal;
      validate: (answer: StructuredResponse) => Result;
    },
  ) {
    return async (input: Input, signal?: AbortSignal) => {
      const { data, stop, validate } = request(input, signal);
      return validate(await model.complete(data, stop));
    };
  }

  return {
    triage: bind(triage.request),
    extract: bind(extract.request),
    connect: bind(connect.request),
    wrapUp: bind(wrapUp.request),
    compareTopics: bind(compareTopics.request),
    findThemes: bind(findThemes.request),
    nudge: bind(nudge.request),
    readPostIts: bind(readPostIts.request),
    assessIdea: bind(assessIdea.request),
    writeBrief: bind(writeBrief.request),
    listen: bind(listen.request),
  };
}
