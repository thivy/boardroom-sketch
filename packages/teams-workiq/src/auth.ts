import { PublicClientApplication, type DeviceCodeRequest } from "@azure/msal-node";
import { WorkIqSetupError as SetupError, type WorkIqDetection } from "@app/contracts";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const scopes = ["api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask"];
export const tenantName = z.union([
  z.uuid(),
  z.literal("organizations"),
  z
    .string()
    .max(253)
    .regex(/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i),
]);
export const accountName = z.email().max(254);

export function launcher() {
  const paths =
    process.platform === "win32"
      ? [join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "npm", "workiq.cmd")]
      : [
          "/opt/homebrew/bin/workiq",
          "/usr/local/bin/workiq",
          join(homedir(), ".local", "bin", "workiq"),
        ];
  const command = Bun.which("workiq") ?? paths.map((path) => Bun.which(path)).find(Boolean);
  if (!command)
    throw new SetupError("Work IQ CLI not found. Check your PATH or use Microsoft sign-in.");
  return command;
}

async function inspect(args: string[], signal: AbortSignal) {
  signal.throwIfAborted();
  const proc = Bun.spawn([launcher(), ...args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "ignore",
    signal,
    windowsHide: true,
  });
  const [output, exit] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  signal.throwIfAborted();
  if (exit !== 0) throw new SetupError("Work IQ CLI did not finish the setup check.");
  return output;
}

export function publicHints(raw: string): Pick<WorkIqDetection, "account" | "tenant"> {
  if (!raw.trim().startsWith("{")) return {};
  let config: unknown;
  try {
    config = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) return {};
    throw error;
  }
  const hints = z
    .object({
      account: accountName.optional().catch(undefined),
      tenantId: tenantName.optional().catch(undefined),
    })
    .safeParse(config);
  return hints.success ? { account: hints.data.account, tenant: hints.data.tenantId } : {};
}

export async function detect(signal: AbortSignal, run = inspect): Promise<WorkIqDetection> {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  const version = (await run(["--version"], limit))
    .trim()
    .match(/^\d+(?:\.\d+){1,3}(?=[+-]|$)/)?.[0];
  limit.throwIfAborted();
  if (!version) throw new SetupError("Could not verify the installed Work IQ CLI version.");
  try {
    return { version, ...publicHints(await run(["config", "show"], limit)) };
  } catch {
    limit.throwIfAborted();
    return { version, problem: "Work IQ was found, but its configuration could not be read." };
  }
}

export type Identity = {
  id: string;
  account: string;
  token?: () => Promise<string>;
};

export function signIn(clientId: string, tenant: string) {
  if (!z.uuid().safeParse(clientId).success || !tenantName.safeParse(tenant).success)
    throw new SetupError(
      "Enter your organization's application (client) ID and a valid tenant ID or domain.",
    );
  const app = new PublicClientApplication({
    auth: { clientId, authority: `https://login.microsoftonline.com/${tenant}` },
  });
  const challenge = Promise.withResolvers<string>();
  const request: DeviceCodeRequest = {
    scopes,
    timeout: 600,
    deviceCodeCallback: ({ userCode }) => challenge.resolve(userCode),
  };
  const done = app.acquireTokenByDeviceCode(request).then((result): Identity => {
    const account = result?.account;
    const claims = z.object({ oid: z.uuid() }).safeParse(result?.idTokenClaims);
    if (!account || !claims.success) throw new Error("Work account not confirmed.");
    return {
      id: claims.data.oid,
      account: account.username,
      token: async () => (await app.acquireTokenSilent({ account, scopes })).accessToken,
    };
  });
  return {
    challenge,
    done,
    cancel: () => {
      request.cancel = true;
      challenge.reject(new Error("Sign-in cancelled."));
    },
  };
}
