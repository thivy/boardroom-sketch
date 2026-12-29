import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { WorkIqSetupError } from "@app/contracts";
import {
  getDefaultEnvironment,
  StdioClientTransport,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { launcher, type Identity } from "@app/teams-workiq/auth";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";

export const origin = "https://workiq.svc.cloud.microsoft";
type Tool = "fetch" | "create_entity" | "do_action" | "delete_entity";
export type Connection = {
  call(tool: Tool, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  close(): Promise<void>;
};

export class WorkIqError extends WorkIqSetupError {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export class TranscriptUnavailable extends WorkIqError {}
export class MeetingNotFound extends WorkIqError {}

function failure(value: unknown, status?: number) {
  const detail = JSON.stringify(value) ?? "";
  if (status === 403 || /forbidden|denied|policy/i.test(detail))
    return new WorkIqError(
      "Access denied. Check Work IQ permissions and the organizer's Teams transcription policy.",
      403,
    );
  if (status === 401 || /unauthorized|login|sign.in/i.test(detail))
    return new WorkIqError("Sign in again with the selected Work IQ account.", 401);
  if (/\b(?:9001|8658)\b/.test(detail))
    return new TranscriptUnavailable(
      "Join this meeting with the selected account and start transcription in Teams.",
      status,
    );
  if (/\b8501\b/.test(detail))
    return new MeetingNotFound("Check the Teams meeting ID and passcode.", status);
  return new WorkIqError(
    "Work IQ did not complete the request. Check your connection and permissions.",
    status,
  );
}

function unpack(value: unknown, tool: Tool): unknown {
  if (Array.isArray(value) && value.length === 1) return unpack(value[0], tool);
  if (value && typeof value === "object") {
    if ("results" in value) return unpack(value.results, tool);
    if ("responses" in value) return unpack(value.responses, tool);
    const status = "statusCode" in value ? Number(value.statusCode) : undefined;
    if (tool === "delete_entity" && status === 404) return null;
    if ((status && status >= 400) || ("error" in value && value.error))
      throw failure(value, status);
    if ("data" in value) return value.data;
    if ("body" in value) return value.body;
  }
  return value;
}

export async function connect(
  identity: Partial<Identity>,
  signal: AbortSignal,
): Promise<Connection> {
  const client = new Client({ name: "boardroom-sketch", version: "1.0" });
  const env = getDefaultEnvironment();
  for (const key of ["APPDATA", "LOCALAPPDATA", "USERPROFILE", "PATH"]) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  const token = identity.token;
  const transport = token
    ? new StreamableHTTPClientTransport(new URL("/mcp", origin), {
        fetch: async (url, init) => {
          const headers = new Headers(init?.headers);
          headers.set("Authorization", `Bearer ${await token()}`);
          return fetch(url, { ...init, headers, redirect: "error" });
        },
      })
    : new StdioClientTransport({
        command: launcher(),
        args: ["mcp", ...(identity.account ? ["--account", identity.account] : [])],
        env,
        stderr: "ignore",
      });
  try {
    await client.connect(transport, { signal, timeout: 20000 });
  } catch {
    await client.close();
    throw new WorkIqError(
      token
        ? "Could not connect to Work IQ. Check Microsoft sign-in."
        : "Could not open Work IQ. Check the CLI installation and run workiq auth login.",
    );
  }
  return {
    close: () => client.close(),
    async call(name, args, abort) {
      const result = await client
        .callTool({ name, arguments: args }, undefined, { signal: abort, timeout: 20000 })
        .catch(() => {
          throw new WorkIqError(
            "Work IQ is unavailable. Check the selected account and connection.",
          );
        });
      if (result.isError) {
        if (name === "delete_entity" && /\b404\b/.test(JSON.stringify(result.content))) return null;
        throw failure(result.structuredContent ?? result.content);
      }
      if (result.structuredContent) return unpack(result.structuredContent, name);
      const text = CallToolResultSchema.parse(result).content.find(
        (part) => part.type === "text",
      )?.text;
      if (!text && name === "delete_entity") return null;
      if (!text) throw new WorkIqError("Work IQ returned no data.");
      try {
        return unpack(JSON.parse(text), name);
      } catch (error) {
        if (error instanceof WorkIqError) throw error;
        throw failure(text);
      }
    },
  };
}
