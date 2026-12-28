import type { AccountRef } from "@app/contracts";
import type { CopilotSession, SessionOptionsBase } from "@microsoft/copilot-sdk";
import { asAccount, emptyWorkingDirectory, NO_TOOLS } from "@app/agents/copilot/runtime";

export async function sessionSettings(account: AccountRef, signal?: AbortSignal) {
  const github = await asAccount(account);
  signal?.throwIfAborted();
  return {
    github,
    workingDirectory: emptyWorkingDirectory(),
    tools: { excludedTools: NO_TOOLS },
    permissions: { onRequest: () => ({ kind: "reject" }) },
  } satisfies SessionOptionsBase;
}

export function abortOnSignal(session: CopilotSession, signal?: AbortSignal) {
  const abort = () => void session.abort().catch(() => {});
  signal?.addEventListener("abort", abort, { once: true });
  return () => signal?.removeEventListener("abort", abort);
}
