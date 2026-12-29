import { WorkIqSetupError, type WorkIqSource } from "@app/contracts";
import { z } from "zod";
import { json, readJson, rejectNonJson } from "@app/features/shared/server/http";
import type { Recorder } from "@app/features/captions/server/recorder";

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("detect") }),
  z.object({ action: z.literal("cli"), account: z.string().max(254).optional() }),
  z.object({
    action: z.literal("direct"),
    clientId: z.string().max(64),
    tenant: z.string().max(253),
  }),
  z.object({ action: z.literal("disconnect") }),
  z.object({ action: z.literal("calendar") }),
  z.object({
    action: z.literal("manual"),
    meetingId: z.string().max(2048),
    passcode: z.string().max(128),
  }),
]);

function local(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  return (
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    (!origin || origin === url.origin) &&
    !request.headers.has("x-forwarded-host")
  );
}

export function discover(request: Request, source?: WorkIqSource) {
  if (!source || !local(request))
    return json({ error: "Work IQ setup is available only in the local app." }, 403);
  return json(source.status());
}

export async function configureWorkIq(
  request: Request,
  source: WorkIqSource | undefined,
  recorder: Recorder,
) {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  if (!source || !local(request))
    return json({ error: "Use the local app to connect Work IQ." }, 403);
  const parsed = action.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "Invalid Work IQ setup request." }, 400);
  const input = parsed.data;
  try {
    if (input.action === "detect") return json(await source.detect(request.signal));
    if (input.action === "calendar") return json(await source.calendar(request.signal));
    if (input.action === "manual") return json(source.manual(input.meetingId, input.passcode));
    if (recorder.busy())
      return json({ error: "Stop meeting capture before switching accounts." }, 409);
    if (input.action === "disconnect") {
      source.disconnect();
      return json({});
    }
    return json(await source.connect(input, request.signal));
  } catch (error) {
    if (error instanceof DOMException)
      return json({ error: "Work IQ setup was cancelled or timed out." }, 408);
    return json(
      {
        error:
          error instanceof WorkIqSetupError
            ? error.message
            : "Could not connect to Work IQ. Check your local setup.",
      },
      502,
    );
  }
}
