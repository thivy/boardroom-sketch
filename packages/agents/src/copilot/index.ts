import type { AccountRef } from "@app/contracts";
import { assessIdea } from "../assess-idea/agent";
import { compareTopics } from "../compare-topics/agent";
import { connect } from "../connect/agent";
import { extract } from "../extract/agent";
import { findThemes } from "../find-themes/agent";
import { listen } from "../listen/agent";
import { nudge } from "../nudge/agent";
import { readPostIts } from "../read-post-its/agent";
import { triage } from "../triage/agent";
import { wrapUp } from "../wrap-up/agent";
import { writeBrief } from "../write-brief/agent";
import { ask } from "../ask/agent";
import { buildDemo } from "../build-demo/agent";

export { gitHubAccounts, copilotClient, modelsOf } from "./runtime";
export { forgetCopilotSession as forgetAsk } from "../ask/session";
export { firstOf, PREFERRED, parseJson } from "./model";
export { PREFERRED_FOR_CODE } from "../build-demo/agent";
export { sessionSettings, abortOnSignal } from "./session-settings";

/** A job retains the selected identity, not a shared conversation. */
export function agentsFor(selected: AccountRef) {
  const account = { ...selected };
  return {
    assessIdea: assessIdea.bind(null, account),
    compareTopics: compareTopics.bind(null, account),
    connect: connect.bind(null, account),
    extract: extract.bind(null, account),
    findThemes: findThemes.bind(null, account),
    listen: listen.bind(null, account),
    nudge: nudge.bind(null, account),
    readPostIts: readPostIts.bind(null, account),
    triage: triage.bind(null, account),
    wrapUp: wrapUp.bind(null, account),
    writeBrief: writeBrief.bind(null, account),
    buildDemo: buildDemo.bind(null, account),
    ask: ask.bind(null, account),
  };
}
